package io.github.yagomilenio.kairos.widget;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** El backend opcional de Kairos, para acciones de EE. UU. Las URL llevan el símbolo ya codificado. */
final class Backend {
    private Backend() {}

    static String quoteUrl(String base, String encodedSymbol) {
        return root(base) + "/v1/quote?provider=twelvedata&symbol=" + encodedSymbol;
    }

    static String candlesUrl(String base, String encodedSymbol, String interval, int limit) {
        return root(base) + "/v1/candles?provider=twelvedata&symbol=" + encodedSymbol + "&interval=" + interval
                + "&limit=" + Math.min(limit, 1000);
    }

    private static String root(String base) {
        return base.replaceAll("/+$", "");
    }

    static double price(String body) throws JSONException {
        return new JSONObject(body).getDouble("price");
    }

    /** En orden cronológico, como las manda la API. */
    static List<Bar> candles(String body) throws JSONException {
        JSONArray rows = new JSONArray(body);
        List<Bar> out = new ArrayList<>(rows.length());
        for (int i = 0; i < rows.length(); i++) {
            JSONObject r = rows.getJSONObject(i);
            out.add(new Bar(r.getLong("time"), r.getDouble("open"), r.getDouble("high"), r.getDouble("low"),
                    r.getDouble("close"), r.getDouble("volume")));
        }
        return out;
    }

    /** {precio, cierre anterior, máximo, mínimo} a partir de velas diarias. */
    static double[] today(List<Bar> daily) throws ApiException {
        if (daily.isEmpty()) throw new ApiException(L.tr("Sin datos", "No data"));
        Bar last = daily.get(daily.size() - 1);
        double previous = daily.size() > 1 ? daily.get(daily.size() - 2).c : last.o;
        return new double[] {last.c, previous, last.h, last.l};
    }
}
