package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.net.Uri;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/** Consultas de una tanda de actualización; las repetidas salen de la caché para no gastar cupo. */
final class Api {
    private static final String BINANCE = "https://data-api.binance.vision/api/v3";
    private static final String TWELVE = "https://api.twelvedata.com";
    /** Velas de más para que los indicadores ya tengan valor en la primera visible. */
    static final int WARMUP = 60;

    private final Map<String, String> cache = new HashMap<>();
    private final String twelveKey;
    private final Context context;
    private final String backend;

    Api(Context context) {
        this.context = context;
        this.twelveKey = Store.twelveKey(context);
        this.backend = Store.apiUrl(context);
    }

    /** Toronto va por EODHD si hay clave; si no, como el resto de acciones. */
    private boolean eodhd(String symbol) {
        return symbol.startsWith(Config.CA_STOCK_PREFIX) && Toronto.configured(context);
    }

    private boolean server(String symbol) {
        return !backend.isEmpty() && symbol.startsWith(Config.STOCK_PREFIX);
    }

    private Eodhd.Quote toronto(String symbol, long now) throws IOException, JSONException, ApiException {
        return Toronto.quote(context, symbol.substring(Config.CA_STOCK_PREFIX.length()), now);
    }

    /** Cierre de Alpha Vantage si hay clave y es posterior al dato de EODHD; si no, null. */
    private Alpha.Close backup(String symbol, Eodhd.Quote delayed, long now) {
        if (!Alpha.configured(context)) return null;
        try {
            Alpha.Close c = Alpha.quote(context, symbol.substring(Config.CA_STOCK_PREFIX.length()), now);
            return delayed == null || c.time > delayed.time ? c : null;
        } catch (IOException | JSONException | ApiException e) {
            return null;
        }
    }

    static String day(long time, TimeZone zone) {
        SimpleDateFormat format = new SimpleDateFormat(L.tr("dd/MM", "d MMM"), Locale.ENGLISH);
        format.setTimeZone(zone);
        return format.format(new Date(time));
    }

    /** Con un fallo permanente de EODHD no se reintenta, y se dice la causa junto al cierre de respaldo. */
    static void markBackup(Asset a, Exception failure, String day) {
        a.retry = failure == null || AlertRule.retrySoon(failure);
        a.error = (a.retry ? "" : failure.getMessage() + " · ") + L.tr("Cierre ", "Close ") + day;
    }

    static void rethrow(Exception failure) throws IOException, JSONException, ApiException {
        if (failure instanceof IOException) throw (IOException) failure;
        // la original: AlertRule.retrySoon distingue por ella si el fallo es temporal
        if (failure instanceof JSONException) throw (JSONException) failure;
        if (failure instanceof ApiException) throw (ApiException) failure;
    }

    /** El último «price» salió de la caché y falta el cierre: hay que volver a pedirlo. */
    boolean closePending;

    /** Velas de 1 minuto de una cripto, para los toques entre dos comprobaciones. */
    List<Bar> minutes(String symbol, int limit) throws IOException, JSONException, ApiException {
        return Parse.klines(get(klines(symbol, "1m", limit, null)));
    }

    /** Último precio, para las alertas. */
    double price(String symbol) throws IOException, JSONException, ApiException {
        closePending = false;
        if (!Config.isStock(symbol)) {
            return new JSONObject(get(BINANCE + "/ticker/price?symbol=" + Uri.encode(symbol))).getDouble("price");
        }
        if (eodhd(symbol)) {
            long now = System.currentTimeMillis();
            Eodhd.Quote q = null;
            Exception failure = null;
            try {
                q = toronto(symbol, now);
                if (!Eodhd.stale(q.time, now)) {
                    closePending = q.pending;
                    return q.close;
                }
            } catch (IOException | JSONException | ApiException e) {
                failure = e;
            }
            Alpha.Close close = backup(symbol, q, now);
            if (close != null && !close.stale) return close.price;
            rethrow(failure);
            // con el cierre pendiente es temporal: la ronda lo vuelve a pedir
            throw new ApiException(L.tr("Dato antiguo", "Old data"), q != null && q.pending ? 503 : 0);
        }
        if (server(symbol)) {
            try {
                return Backend.price(get(Backend.quoteUrl(backend, Uri.encode(symbol))));
            } catch (IOException | JSONException | ApiException e) {
                if (twelveKey.isEmpty()) throw e;
            }
        }
        if (twelveKey.isEmpty()) throw new ApiException(L.tr("Falta la clave de Twelve Data", "Missing Twelve Data key"));
        return Parse.quote(get(TWELVE + "/quote?symbol=" + ticker(symbol) + "&apikey=" + Uri.encode(twelveKey)))[0];
    }

    /** «bars»: velas de acciones ya descargadas que aún valen, para no pedirlas otra vez. */
    Asset fetch(Kind kind, Config cfg, String symbol, long now, List<Bar> bars) {
        Asset a = new Asset(symbol);
        boolean chart = kind.bars > 0 && !(kind == Kind.LIST && cfg.mini.equals("none"));
        try {
            if (Config.isStock(symbol)) stock(a, kind, cfg, chart, now, bars);
            else crypto(a, kind, cfg, chart, now);
        } catch (ApiException e) {
            a.error = e.getMessage();
            a.retry = e.temporary;
        } catch (IOException e) {
            a.error = L.tr("Sin conexión", "Offline");
            a.retry = true;
        } catch (JSONException e) {
            a.error = L.tr("Sin datos", "No data");
            a.retry = true;
        }
        return a;
    }

    private void crypto(Asset a, Kind kind, Config cfg, boolean chart, long now)
            throws IOException, JSONException, ApiException {
        int shown = kind.bars > 0 ? kind.bars : 48;
        if (chart || cfg.period == Calc.Period.CHART) {
            a.bars.addAll(Parse.klines(get(klines(a.symbol, cfg.interval, shown + WARMUP, null))));
        }
        if (cfg.period == Calc.Period.CHART) {
            fromBars(a, a.bars, shown);
            return;
        }
        long start = Calc.periodStart(cfg.period, now, TimeZone.getDefault());
        List<Bar> span = Parse.klines(get(klines(a.symbol, Calc.periodInterval(cfg.period), 1000, start)));
        fromBars(a, span, span.size());
    }

    private void stock(Asset a, Kind kind, Config cfg, boolean chart, long now, List<Bar> known)
            throws IOException, JSONException, ApiException {
        // EODHD no da histórico: 7d, 30d y gráfica siguen por Twelve Data
        if (eodhd(a.symbol) && cfg.period != Calc.Period.CHART && cfg.period != Calc.Period.D7
                && cfg.period != Calc.Period.D30) {
            Eodhd.Quote q = null;
            Exception failure = null;
            try {
                q = toronto(a.symbol, now);
            } catch (IOException | JSONException | ApiException e) {
                failure = e;
            }
            if (q == null || Eodhd.stale(q.time, now)) {
                Alpha.Close close = backup(a.symbol, q, now);
                if (close != null) {
                    a.price = close.price;
                    a.ref = close.previous;
                    a.high = close.high;
                    a.low = close.low;
                    a.dated = true;
                    a.pending = q != null && q.pending && close.stale;
                    markBackup(a, failure, day(close.time, TimeZone.getTimeZone("UTC")));
                    return;
                }
            }
            if (failure instanceof IOException) throw (IOException) failure;
            if (failure instanceof JSONException) throw (JSONException) failure;
            if (failure != null) throw (ApiException) failure;
            a.pending = q.pending;
            a.price = q.close;
            a.ref = q.previousClose;
            a.high = q.high;
            a.low = q.low;
            if (Eodhd.stale(q.time, now)) {
                a.dated = true;
                a.retry = true;
                a.error = L.tr("Dato del ", "Data from ") + day(q.time, TimeZone.getDefault());
            }
            return;
        }
        if (server(a.symbol)) {
            try {
                listed(a, kind, cfg, chart, now, known, true);
                return;
            } catch (IOException | JSONException | ApiException e) {
                if (twelveKey.isEmpty()) throw e;
                a.bars.clear();
            }
        }
        if (twelveKey.isEmpty()) throw new ApiException(L.tr("Falta la clave de Twelve Data", "Missing Twelve Data key"));
        listed(a, kind, cfg, chart, now, known, false);
    }

    /** Acción por velas: del backend o de Twelve Data con la clave del usuario. */
    private void listed(Asset a, Kind kind, Config cfg, boolean chart, long now, List<Bar> known, boolean server)
            throws IOException, JSONException, ApiException {
        int shown = kind.bars > 0 ? kind.bars : 48;
        if (cfg.period != Calc.Period.CHART && known != null && !known.isEmpty()) {
            a.bars.addAll(known);
        } else if (chart || cfg.period == Calc.Period.CHART) {
            a.bars.addAll(stockBars(a.symbol, cfg.interval, shown + WARMUP, server));
        }
        if (cfg.period == Calc.Period.CHART) {
            fromBars(a, a.bars, shown);
        } else if (cfg.period == Calc.Period.D7 || cfg.period == Calc.Period.D30) {
            long start = Calc.periodStart(cfg.period, now, TimeZone.getDefault());
            List<Bar> daily = stockBars(a.symbol, "1d", 60, server);
            int first = 0;
            while (first < daily.size() - 1 && daily.get(first).t <= start) first++;
            fromBars(a, daily, daily.size() - first);
            // la referencia es el último cierre anterior al periodo
            if (first > 0) a.ref = daily.get(first - 1).c;
        } else {
            // la bolsa cierra: «hoy» y «24h» se miden contra el cierre anterior
            double[] q = server ? Backend.today(stockBars(a.symbol, "1d", 2, true))
                    : Parse.quote(get(TWELVE + "/quote?symbol=" + ticker(a.symbol)
                            + "&apikey=" + Uri.encode(twelveKey)));
            a.price = q[0];
            a.ref = q[1];
            a.high = q[2];
            a.low = q[3];
        }
    }

    private List<Bar> stockBars(String symbol, String interval, int size, boolean server)
            throws IOException, JSONException, ApiException {
        if (server) return Backend.candles(get(Backend.candlesUrl(backend, Uri.encode(symbol), interval, size)));
        return Parse.series(get(series(symbol, interval, size)));
    }

    /** Precio, referencia, máximo y mínimo de las últimas «count» velas. */
    private static void fromBars(Asset a, List<Bar> bars, int count) throws ApiException {
        if (bars.isEmpty() || count <= 0) throw new ApiException(L.tr("Sin datos", "No data"));
        List<Bar> span = bars.subList(Math.max(0, bars.size() - count), bars.size());
        a.price = span.get(span.size() - 1).c;
        a.ref = span.get(0).o;
        a.high = span.get(0).h;
        a.low = span.get(0).l;
        for (Bar b : span) {
            a.high = Math.max(a.high, b.h);
            a.low = Math.min(a.low, b.l);
        }
    }

    private static String klines(String symbol, String interval, int limit, Long start) {
        return BINANCE + "/klines?symbol=" + Uri.encode(symbol) + "&interval=" + interval + "&limit=" + limit
                + (start == null ? "" : "&startTime=" + start);
    }

    private static String ticker(String symbol) {
        boolean toronto = symbol.startsWith(Config.CA_STOCK_PREFIX);
        String prefix = toronto ? Config.CA_STOCK_PREFIX : Config.STOCK_PREFIX;
        return Uri.encode(symbol.substring(prefix.length()))
                + (toronto ? "&country=Canada&exchange=TSX" : "&country=United%20States");
    }

    private String series(String symbol, String interval, int size) {
        String td = interval.equals("1d") ? "1day" : interval.equals("1w") ? "1week"
                : interval.endsWith("m") ? interval + "in" : interval;
        return TWELVE + "/time_series?symbol=" + ticker(symbol) + "&interval=" + td
                + "&outputsize=" + size + "&timezone=UTC&apikey=" + Uri.encode(twelveKey);
    }

    private String get(String url) throws IOException, ApiException {
        String cached = cache.get(url);
        if (cached != null) return cached;
        boolean own = !backend.isEmpty() && url.startsWith(backend.replaceAll("/+$", "") + "/");
        String body = download(url, own ? Store.apiToken(context) : null);
        cache.put(url, body);
        return body;
    }

    static ApiException httpError(int status) {
        if (status == 400) return new ApiException(L.tr("Símbolo no válido", "Invalid symbol"));
        return new ApiException(status == 429 ? L.tr("Demasiadas consultas", "Too many requests") : "Error " + status, status);
    }

    static String download(String url) throws IOException, ApiException {
        return download(url, null);
    }

    private static String download(String url, String apiToken) throws IOException, ApiException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(15_000);
        if (apiToken != null && !apiToken.isEmpty()) {
            c.setRequestProperty("x-api-token", apiToken);
            // una redirección se llevaría la cabecera a otro servidor
            c.setInstanceFollowRedirects(false);
        }
        try {
            int status = c.getResponseCode();
            if (status != 200) throw httpError(status);
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int n; (n = in.read(buffer)) != -1; ) out.write(buffer, 0, n);
                return out.toString("UTF-8");
            }
        } finally {
            c.disconnect();
        }
    }
}
