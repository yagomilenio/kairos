package io.github.yagomilenio.kairos.widget;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Lo último que se sabe de un símbolo; se guarda para poder redibujar sin red. */
final class Asset {
    String symbol;
    double price = Double.NaN, ref, high, low;
    final List<Bar> bars = new ArrayList<>();
    /** Motivo por el que la última consulta falló; vacío si fue bien. */
    String error = "";
    /** El precio es antiguo y el error da su fecha: no se cambia por el de antes. No se guarda. */
    boolean dated;

    /** El fallo puede resolverse solo: se vuelve a pedir sin esperar a la siguiente sesión. */
    boolean retry;

    /** Falta el cierre de la última sesión: se vuelve a pedir solo este valor. */
    boolean pending;

    Asset(String symbol) {
        this.symbol = symbol;
    }

    boolean hasData() {
        return !Double.isNaN(price);
    }

    /** No hace falta volver a pedirlo pronto. */
    boolean settled() {
        return error.isEmpty() ? hasData() : !retry;
    }

    JSONObject toJson() throws JSONException {
        JSONArray rows = new JSONArray();
        for (Bar b : bars) rows.put(new JSONArray().put(b.t).put(b.o).put(b.h).put(b.l).put(b.c).put(b.v));
        JSONObject o = new JSONObject().put("symbol", symbol).put("error", error).put("retry", retry).put("pending", pending)
                .put("bars", rows);
        if (hasData()) o.put("price", price).put("ref", ref).put("high", high).put("low", low);
        return o;
    }

    static Asset fromJson(JSONObject o) throws JSONException {
        Asset a = new Asset(o.getString("symbol"));
        a.error = o.optString("error");
        a.retry = o.optBoolean("retry", !a.error.isEmpty());
        a.pending = o.optBoolean("pending");
        a.price = o.optDouble("price", Double.NaN);
        a.ref = o.optDouble("ref", 0);
        a.high = o.optDouble("high", 0);
        a.low = o.optDouble("low", 0);
        a.bars.addAll(Parse.klines(o.getJSONArray("bars").toString()));
        return a;
    }
}
