package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.net.Uri;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/** Cierres diarios de Toronto (Alpha Vantage, 25 consultas al día): respaldo de EODHD en el widget y las alertas. */
final class Alpha {
    static final String KEY_NAME = "kairos:alphavantage:key";
    private static final long TTL = 6 * 60 * 60_000L;
    /** Cada intento gasta cupo, también el fallido. */
    private static final long ERROR_TTL = 60 * 60_000L;
    /** Un corte de red o una ráfaga se pasan pronto. */
    private static final long SHORT_TTL = 5 * 60_000L;
    /** Al tercer fallo pasajero seguido ya no es un bache: se deja de gastar cupo cada poco. */
    private static final int MAX_FAILURES = 3;

    static final class Close {
        long time;
        double price, previous, high, low;
        /** De una descarga caducada o de una sesión anterior: se enseña, pero no dispara alertas. */
        boolean stale;
    }

    private Alpha() {}

    static boolean configured(Context c) {
        return !Store.apiUrl(c).isEmpty();
    }

    static Close quote(Context c, String ticker, long now) throws IOException, JSONException, ApiException {
        return load(c, ticker, now, new JSONObject());
    }

    /** La serie diaria para la app: el cuerpo de Alpha («body») y cuándo se descargó («at»). */
    static JSONObject daily(Context c, String ticker, long now) throws IOException, JSONException, ApiException {
        JSONObject state = new JSONObject();
        load(c, ticker, now, state);
        return state.getJSONObject(ticker);
    }

    /** Deja en «out» la entrada del valor tal como queda en la caché. */
    private static synchronized Close load(Context c, String ticker, long now, JSONObject out)
            throws IOException, JSONException, ApiException {
        String base = Store.apiUrl(c);
        if (base.isEmpty()) throw new ApiException(L.tr("Falta el servidor", "Missing server"));
        String token = Store.apiToken(c);
        String own = Store.keys(c).optString(KEY_NAME);
        String key = base + " " + token + " " + own;
        AtomicFile file = new AtomicFile(new File(c.getFilesDir(), "alphavantage.json"));
        JSONObject state;
        try {
            state = new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) {
            state = new JSONObject();
        }
        String url = Api.relay(base, "alphavantage") + "/query?function=TIME_SERIES_DAILY&symbol="
                + Uri.encode(ticker.replace('.', '-')) + ".TRT"
                + (own.isEmpty() ? "" : "&apikey=" + Uri.encode(own));
        Close close = get(state, ticker, now, key, () -> Api.download(url, token), s -> {
            FileOutputStream stream = file.startWrite();
            try {
                stream.write(s.toString().getBytes(StandardCharsets.UTF_8));
                file.finishWrite(stream);
            } catch (IOException e) {
                file.failWrite(stream);
                throw e;
            }
        });
        out.put(ticker, state.getJSONObject(ticker));
        return close;
    }

    static Close get(JSONObject state, String ticker, long now, String key, Eodhd.Source source, Eodhd.Sink sink)
            throws IOException, JSONException, ApiException {
        JSONObject entry = state.optJSONObject(ticker);
        if (entry == null) state.put(ticker, entry = new JSONObject());
        String cached = entry.optString("body");
        boolean fresh = !cached.isEmpty() && now - entry.optLong("at") < TTL;
        // con otra clave, el fallo anterior ya no dice nada
        String mark = fingerprint(key);
        if (!mark.equals(entry.optString("key"))) {
            entry.put("key", mark).put("retry", 0).remove("failures");
            entry.remove("error");
        }
        if (!fresh && now >= entry.optLong("retry")) {
            entry.put("retry", now + ERROR_TTL).put("temporary", false).remove("error");
            sink.save(state); // antes de llamar, por si el proceso muere
            try {
                String body = source.download();
                Close c = parse(body);
                entry.put("body", body).put("at", now).put("retry", 0).remove("failures");
                sink.save(state);
                c.stale = oldSession(c, now);
                return c;
            } catch (IOException | JSONException | ApiException e) {
                // solo los mensajes propios, que son fijos: los de red pueden llevar la URL con la clave
                if (e instanceof ApiException) entry.put("error", e.getMessage());
                if (e instanceof IOException || e instanceof ApiException && ((ApiException) e).temporary) {
                    int failures = entry.optInt("failures") + 1;
                    entry.put("failures", failures).put("temporary", true)
                            .put("retry", now + (failures < MAX_FAILURES ? SHORT_TTL : ERROR_TTL));
                }
                sink.save(state);
                if (cached.isEmpty()) throw e;
            }
        }
        if (cached.isEmpty()) {
            String message = entry.optString("error", L.tr("Sin datos de Alpha Vantage", "No Alpha Vantage data"));
            throw entry.optBoolean("temporary") ? new ApiException(message, 429) : new ApiException(message);
        }
        Close c = parse(cached);
        c.stale = !fresh || oldSession(c, now);
        return c;
    }

    /** Huella de la clave: basta para saber si ha cambiado y no la deja en claro en la caché. */
    private static String fingerprint(String key) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(key.getBytes(StandardCharsets.UTF_8));
            return String.format(Locale.ROOT, "%064x", new BigInteger(1, hash));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** El cierre solo trae fecha: se compara el final de ese día con la última sesión abierta. */
    private static boolean oldSession(Close c, long now) {
        return Eodhd.stale(c.time + 24 * 60 * 60_000L - 1, now);
    }

    private static Close parse(String body) throws JSONException, ApiException {
        JSONObject json = new JSONObject(body);
        JSONObject days = json.optJSONObject("Time Series (Daily)");
        // el aviso de ráfaga también menciona el cupo diario
        String notice = json.optString("Information", json.optString("Note")).toLowerCase(Locale.ROOT);
        if (days == null && notice.matches("(?s).*(spreading out|per second|per minute).*")) {
            throw new ApiException(L.tr("Demasiadas consultas seguidas a Alpha Vantage. Se reintentará en unos minutos", "Too many Alpha Vantage requests in a row. Retrying in a few minutes"), 429);
        }
        if (days == null && json.has("Error Message")) {
            throw new ApiException(L.tr("Alpha Vantage no reconoce el valor o la clave", "Alpha Vantage does not recognise the symbol or the key"));
        }
        if (days == null && notice.matches("(?s).*(per day|daily).*")) {
            throw new ApiException(L.tr("Has agotado las consultas de hoy de Alpha Vantage. Vuelve a intentarlo mañana", "You have used up today's Alpha Vantage requests. Try again tomorrow"));
        }
        // los avisos de cupo y los errores llegan sin serie
        if (days == null) throw new ApiException(L.tr("Alpha Vantage no ha dado datos", "Alpha Vantage returned no data"));
        List<String> dates = new ArrayList<>();
        for (Iterator<String> i = days.keys(); i.hasNext(); ) dates.add(i.next());
        if (dates.size() < 2) throw new ApiException(L.tr("Alpha Vantage no ha dado datos", "Alpha Vantage returned no data"));
        Collections.sort(dates);
        String date = dates.get(dates.size() - 1);
        JSONObject last = days.getJSONObject(date);
        Close c = new Close();
        c.price = last.getDouble("4. close");
        c.high = last.getDouble("2. high");
        c.low = last.getDouble("3. low");
        c.previous = days.getJSONObject(dates.get(dates.size() - 2)).getDouble("4. close");
        SimpleDateFormat format = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT);
        format.setTimeZone(TimeZone.getTimeZone("UTC"));
        try {
            c.time = format.parse(date).getTime();
        } catch (ParseException e) {
            throw new ApiException(L.tr("Alpha Vantage no ha dado datos", "Alpha Vantage returned no data"));
        }
        return c;
    }
}
