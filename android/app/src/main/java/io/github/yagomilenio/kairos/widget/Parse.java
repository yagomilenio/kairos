package io.github.yagomilenio.kairos.widget;

import java.text.ParseException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Respuestas de Binance y Twelve Data. */
final class Parse {
    private Parse() {}

    static List<Bar> klines(String body) throws JSONException {
        JSONArray rows = new JSONArray(body);
        List<Bar> out = new ArrayList<>(rows.length());
        for (int i = 0; i < rows.length(); i++) {
            JSONArray r = rows.getJSONArray(i);
            out.add(new Bar(r.getLong(0), r.getDouble(1), r.getDouble(2), r.getDouble(3), r.getDouble(4), r.getDouble(5)));
        }
        return out;
    }

    /** Twelve Data responde los errores con status «error» y un código en el cuerpo. */
    private static JSONObject twelve(String body) throws JSONException, ApiException {
        JSONObject o = new JSONObject(body);
        if ("error".equals(o.optString("status"))) {
            int code = o.optInt("code");
            if (code == 429) throw new ApiException(L.tr("Sin cuota de Twelve Data", "Twelve Data quota used up"), code);
            if (code == 401) throw new ApiException(L.tr("Clave no válida", "Invalid key"));
            throw new ApiException(L.tr("Sin datos", "No data"), code);
        }
        return o;
    }

    /** Llegan de la más nueva a la más antigua; se devuelven en orden cronológico. */
    static List<Bar> series(String body) throws JSONException, ApiException {
        JSONArray rows = twelve(body).getJSONArray("values");
        if (rows.length() == 0) throw new ApiException(L.tr("Sin precios", "No prices"));
        List<Bar> out = new ArrayList<>(rows.length());
        for (int i = rows.length() - 1; i >= 0; i--) {
            JSONObject r = rows.getJSONObject(i);
            out.add(new Bar(utc(r.getString("datetime")), r.getDouble("open"), r.getDouble("high"),
                    r.getDouble("low"), r.getDouble("close"), r.optDouble("volume", 0)));
        }
        return out;
    }

    /** {precio, cierre anterior, máximo, mínimo} */
    static double[] quote(String body) throws JSONException, ApiException {
        JSONObject o = twelve(body);
        return new double[] {
            o.getDouble("close"), o.getDouble("previous_close"), o.getDouble("high"), o.getDouble("low")
        };
    }

    private static long utc(String datetime) throws JSONException {
        SimpleDateFormat f = new SimpleDateFormat(datetime.length() > 10 ? "yyyy-MM-dd HH:mm:ss" : "yyyy-MM-dd", Locale.ROOT);
        f.setTimeZone(TimeZone.getTimeZone("UTC"));
        try {
            return f.parse(datetime).getTime();
        } catch (ParseException e) {
            throw new JSONException(L.tr("Fecha no válida: ", "Invalid date: ") + datetime);
        }
    }
}
