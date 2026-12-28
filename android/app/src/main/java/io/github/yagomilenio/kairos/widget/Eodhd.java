package io.github.yagomilenio.kairos.widget;

import java.io.IOException;
import java.util.Calendar;
import java.util.TimeZone;
import org.json.JSONException;
import org.json.JSONObject;

/** Cotización de Toronto con retraso (EODHD, plan gratis: 20 consultas al día). */
final class Eodhd {
    static final int DAILY_CALLS = 20;
    private static final long MIN_INTERVAL = 30 * 60_000L;
    /** Con la bolsa cerrada, un fallo se reintenta despacio para no comerse el cupo de la sesión siguiente. */
    private static final long CLOSED_RETRY = 2 * 60 * 60_000L;
    /** La sesión acaba a las 16:00 de Toronto; los datos llegan hasta 20 min tarde. */
    private static final int LAST_MINUTE = 16 * 60 + 20;

    static final class Quote {
        long time;
        double open, high, low, close, previousClose;
        /** De la caché, con el cierre de la última sesión todavía sin recoger. */
        boolean pending;
    }

    static Quote parse(String body) throws JSONException {
        JSONObject o = new JSONObject(body);
        Quote q = new Quote();
        // sin datos, EODHD manda "NA": getDouble falla y no se guarda un cero
        q.time = o.getLong("timestamp") * 1000;
        q.open = o.getDouble("open");
        q.high = o.getDouble("high");
        q.low = o.getDouble("low");
        q.close = o.getDouble("close");
        q.previousClose = o.getDouble("previousClose");
        return q;
    }

    interface Source {
        String download() throws IOException, ApiException;
    }

    /** Mensaje corto para el widget: qué fuente ha fallado y qué hacer. */
    static ApiException error(int status) {
        String text = status == 401 ? L.tr("EODHD: revisa la clave", "EODHD: check your key")
                : status == 402 ? L.tr("EODHD: cupo agotado", "EODHD: quota used up")
                : status == 403 ? L.tr("EODHD 403: revisa plan", "EODHD 403: check plan")
                : status == 404 ? L.tr("EODHD: símbolo no hallado", "EODHD: symbol not found")
                : status == 429 ? L.tr("EODHD: espera un poco", "EODHD: wait a moment")
                : "EODHD: error " + status;
        return new ApiException(text, status);
    }

    interface Sink {
        void save(JSONObject state) throws IOException;
    }

    /** Con otra clave no valen ni los rechazos ni las esperas de la anterior; el cupo gastado se conserva. */
    static void useKey(JSONObject state, String key) throws JSONException {
        if (state.has("key") && state.getInt("key") == key.hashCode()) return;
        state.put("key", key.hashCode());
        JSONObject symbols = state.optJSONObject("symbols");
        if (symbols == null) return;
        for (java.util.Iterator<String> i = symbols.keys(); i.hasNext(); ) {
            JSONObject entry = symbols.getJSONObject(i.next());
            entry.remove("rejected");
            entry.remove("blocked");
            entry.remove("at");
        }
    }

    /** Cotización nueva si el cupo lo permite; si no, o si falla, la última guardada. */
    static Quote get(JSONObject state, String ticker, long now, Source source, Sink sink)
            throws IOException, JSONException, ApiException {
        boolean ask = reserve(state, ticker, now);
        sink.save(state); // antes de llamar: el gasto queda apuntado aunque el proceso muera
        JSONObject entry = state.getJSONObject("symbols").getJSONObject(ticker);
        String cached = entry.optString("body");
        if (ask) {
            try {
                String body = source.download();
                Quote q = parse(body);
                entry.put("body", body);
                entry.remove("rejected");
                done(state, ticker, now);
                sink.save(state);
                return q;
            } catch (IOException | JSONException | ApiException e) {
                // un rechazo se recuerda: durante la espera no puede pasar por un fallo temporal
                if (e instanceof ApiException && !((ApiException) e).temporary) entry.put("rejected", e.getMessage());
                else entry.remove("rejected");
                // el plan no cubre el valor: repetir la consulta solo gastaría cupo
                if (e instanceof ApiException && ((ApiException) e).code == 403) entry.put("blocked", now);
                sink.save(state);
                if (cached.isEmpty()) throw e;
            }
        }
        if (cached.isEmpty()) {
            String rejected = entry.optString("rejected");
            if (!rejected.isEmpty()) throw new ApiException(rejected);
            throw new ApiException(L.tr("Sin datos de EODHD todavía", "No EODHD data yet"), 503);
        }
        Quote q = parse(cached);
        // con un rechazo no se espera nada: no es un fallo temporal
        q.pending = !open(now) && entry.optLong("ok") < lastClose(now) && entry.optString("rejected").isEmpty();
        return q;
    }

    /** Anterior a la última sesión que ya puede haber dado precios: no puede pasar por actual. */
    static boolean stale(long time, long now) {
        return time < lastOpen(now);
    }

    /** Apertura de la última sesión abierta hace al menos 20 min, el retraso de los datos. */
    private static long lastOpen(long now) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Toronto"));
        c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY, 9);
        c.set(Calendar.MINUTE, 30);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        while (c.getTimeInMillis() + 20 * 60_000L > now || !tradingDay(c)) {
            c.add(Calendar.DATE, -1);
        }
        return c.getTimeInMillis();
    }

    /** Último cierre de sesión; no tiene en cuenta los cierres anticipados. */
    private static long lastClose(long now) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Toronto"));
        c.setTimeInMillis(now);
        c.set(Calendar.HOUR_OF_DAY, LAST_MINUTE / 60);
        c.set(Calendar.MINUTE, LAST_MINUTE % 60);
        c.set(Calendar.SECOND, 0);
        c.set(Calendar.MILLISECOND, 0);
        while (c.getTimeInMillis() > now || !tradingDay(c)) {
            c.add(Calendar.DATE, -1);
        }
        return c.getTimeInMillis();
    }

    private static boolean tradingDay(Calendar c) {
        int day = c.get(Calendar.DAY_OF_WEEK);
        return day != Calendar.SATURDAY && day != Calendar.SUNDAY && !Calc.torontoHoliday(c);
    }

    private static boolean open(long now) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Toronto"));
        c.setTimeInMillis(now);
        int minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        return tradingDay(c) && minute >= 9 * 60 + 30 && minute < LAST_MINUTE;
    }

    /**
     * Decide si toca consultar y, si toca, apunta el gasto en «state» antes de la llamada: una fallida también cuenta.
     * El contador se reinicia a medianoche UTC.
     */
    static boolean reserve(JSONObject state, String ticker, long now) throws JSONException {
        long day = now / 86_400_000L;
        if (state.optLong("day") != day) state.put("day", day).put("used", 0);
        JSONObject symbols = state.optJSONObject("symbols");
        if (symbols == null) state.put("symbols", symbols = new JSONObject());
        JSONObject entry = symbols.optJSONObject(ticker);
        if (entry == null) symbols.put(ticker, entry = new JSONObject());
        entry.put("seen", day);

        int used = state.optInt("used");
        if (used >= DAILY_CALLS || blocked(entry, now)) return false;
        int today = 0;
        for (java.util.Iterator<String> i = symbols.keys(); i.hasNext(); ) {
            JSONObject other = symbols.getJSONObject(i.next());
            if (other.optLong("seen") == day && !blocked(other, now)) today++;
        }
        long at = entry.optLong("at");
        if (open(now)) {
            if (at != 0 && now - at < interval(today, used, now)) return false;
        } else {
            long close = lastClose(now);
            if (entry.optLong("ok") >= close) return false;
            // los reintentos dejan medio cupo libre: tras medianoche UTC gastan ya el de la sesión siguiente
            if (at >= close && (now - at < CLOSED_RETRY || used >= DAILY_CALLS / 2)) return false;
        }
        entry.put("at", now);
        state.put("used", used + 1);
        return true;
    }

    /** Rechazado por el plan hace menos de una semana; después se prueba otra vez por si ha cambiado. */
    private static boolean blocked(JSONObject entry, long now) {
        return now - entry.optLong("blocked") < 7 * 86_400_000L;
    }

    /** La consulta reservada ha traído datos. */
    static void done(JSONObject state, String ticker, long now) throws JSONException {
        state.getJSONObject("symbols").getJSONObject(ticker).put("ok", now);
    }

    /** Espera mínima entre consultas de un símbolo para que el cupo llegue al cierre. */
    static long interval(int symbols, int usedToday, long now) {
        int perSymbol = (DAILY_CALLS - usedToday) / Math.max(1, symbols);
        if (perSymbol <= 0) return Long.MAX_VALUE;
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/Toronto"));
        c.setTimeInMillis(now);
        int left = LAST_MINUTE - (c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE));
        return Math.max(MIN_INTERVAL, left * 60_000L / perSymbol);
    }
}
