package io.github.yagomilenio.kairos.widget;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Las tres consultas de Alpha Vantage que necesita el widget de PER y PEG, con caché de un día. */
final class Fundamentals {
    private static final long TTL = 24 * 60 * 60_000L;
    private static final long ERROR_TTL = 60 * 60_000L;
    private static final long SHORT_TTL = 5 * 60_000L;
    static final String[] FUNCTIONS = {"EARNINGS", "SPLITS", "TIME_SERIES_MONTHLY"};
    private static final String[] FIELDS = {"quarterlyEarnings", "data", "Monthly Time Series"};

    interface Source {
        String download(String function) throws IOException, ApiException;
    }

    static final class Result {
        List<Valuation.Point> points = new ArrayList<>();
        /** Vacío si todo está al día. */
        String error = "";
    }

    private Fundamentals() {}

    /** Descarga lo caducado en «state», que el llamante guarda, y calcula con lo que haya. */
    static Result load(JSONObject state, long now, Source source) throws JSONException {
        String error = "";
        for (int i = 0; i < FUNCTIONS.length && now >= state.optLong("retry"); i++) {
            JSONObject entry = state.optJSONObject(FUNCTIONS[i]);
            if (entry != null && now - entry.optLong("at") < TTL) continue;
            try {
                JSONObject body = new JSONObject(source.download(FUNCTIONS[i]));
                if (!body.has(FIELDS[i])) throw notice(body);
                state.put(FUNCTIONS[i], new JSONObject().put("at", now).put("body", body));
                state.remove("error");
            } catch (ApiException e) {
                // cada intento gasta cupo: no se insiste enseguida
                state.put("retry", now + (e.temporary ? SHORT_TTL : ERROR_TTL)).put("error", e.getMessage());
            } catch (IOException | JSONException e) {
                // el mensaje de red puede llevar la dirección con la clave
                state.put("retry", now + SHORT_TTL).put("error", L.tr("Sin conexión", "No connection"));
            }
        }
        error = state.optString("error", error);
        Result result = calculate(state);
        result.error = error;
        return result;
    }

    private static ApiException notice(JSONObject body) {
        String text = body.optString("Information", body.optString("Note"));
        if (text.matches("(?is).*(spreading out|per second|per minute).*")) {
            return new ApiException(L.tr("Demasiadas consultas seguidas", "Too many requests in a row"), 429);
        }
        if (text.matches("(?is).*(per day|daily).*")) {
            return new ApiException(L.tr("Cupo diario de Alpha Vantage agotado", "Alpha Vantage daily quota used up"));
        }
        return new ApiException(L.tr("Alpha Vantage no ha dado datos", "Alpha Vantage returned no data"));
    }

    private static JSONObject body(JSONObject state, int i) {
        JSONObject entry = state.optJSONObject(FUNCTIONS[i]);
        return entry == null ? null : entry.optJSONObject("body");
    }

    private static Result calculate(JSONObject state) throws JSONException {
        Result result = new Result();
        JSONObject earnings = body(state, 0), splitBody = body(state, 1), prices = body(state, 2);
        // sin desdoblamientos la gráfica saldría falseada
        if (earnings == null || splitBody == null || prices == null) return result;

        List<Valuation.Quarter> quarters = new ArrayList<>();
        JSONArray rows = earnings.getJSONArray(FIELDS[0]);
        for (int i = rows.length() - 1; i >= 0; i--) {
            JSONObject row = rows.getJSONObject(i);
            double eps = row.optDouble("reportedEPS");
            // un hueco haría que «doce meses» sumara trimestres salteados
            if (Double.isNaN(eps)) quarters.clear();
            else quarters.add(new Valuation.Quarter(row.getString("reportedDate"), eps));
        }

        List<Valuation.Split> splits = new ArrayList<>();
        JSONArray changes = splitBody.getJSONArray(FIELDS[1]);
        for (int i = 0; i < changes.length(); i++) {
            JSONObject row = changes.getJSONObject(i);
            double factor = row.optDouble("split_factor");
            if (factor > 0) splits.add(new Valuation.Split(row.getString("effective_date"), factor));
        }

        JSONObject months = prices.getJSONObject(FIELDS[2]);
        List<String> dates = new ArrayList<>();
        for (Iterator<String> i = months.keys(); i.hasNext(); ) dates.add(i.next());
        Collections.sort(dates);
        List<Double> closes = new ArrayList<>();
        for (String date : dates) closes.add(months.getJSONObject(date).getDouble("4. close"));
        result.points = Valuation.series(dates, closes, quarters, splits);
        return result;
    }
}
