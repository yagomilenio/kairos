package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.net.Uri;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Un archivo por acción: varios widgets del mismo valor comparten las consultas. */
final class FundamentalsCache {
    /** Aparte del cerrojo de «refresh», para que dibujar no espere a la red. */
    private static final Object FILES = new Object();

    private FundamentalsCache() {}

    private static AtomicFile file(Context c, String symbol) {
        return new AtomicFile(new File(c.getFilesDir(), "fundamentals_" + symbol.replace(':', '_') + ".json"));
    }

    private static JSONObject state(Context c, String symbol) {
        synchronized (FILES) {
            try {
                return new JSONObject(new String(file(c, symbol).readFully(), StandardCharsets.UTF_8));
            } catch (IOException | JSONException e) {
                return new JSONObject();
            }
        }
    }

    private static Fundamentals.Result failure(String message) {
        Fundamentals.Result r = new Fundamentals.Result();
        r.error = message;
        return r;
    }

    /** Solo lo guardado, sin red. */
    static Fundamentals.Result read(Context c, String symbol) {
        if (Store.apiUrl(c).isEmpty()) return failure(L.tr("Falta el servidor", "Missing server"));
        if (Store.keys(c).optString(Alpha.KEY_NAME).isEmpty()) {
            return failure(L.tr("Falta tu clave de Alpha Vantage", "Your Alpha Vantage key is missing"));
        }
        try {
            return Fundamentals.load(state(c, symbol), Long.MIN_VALUE, null);
        } catch (JSONException e) {
            return failure(L.tr("Datos no válidos", "Invalid data"));
        }
    }

    static synchronized void refresh(Context c, String symbol, long now) {
        String base = Store.apiUrl(c), key = Store.keys(c).optString(Alpha.KEY_NAME);
        if (base.isEmpty() || key.isEmpty() || !symbol.startsWith(Config.STOCK_PREFIX)) return;
        String query = "&symbol=" + Uri.encode(Config.label(symbol)) + "&apikey=" + Uri.encode(key);
        JSONObject state = state(c, symbol);
        try {
            // con otra clave o servidor, el fallo anterior ya no dice nada
            int mark = (base + " " + key).hashCode();
            if (state.optInt("mark") != mark) {
                state.put("mark", mark).remove("retry");
                state.remove("error");
            }
            Fundamentals.load(state, now,
                    function -> Api.download(Api.relay(base, "alphavantage") + "/query?function=" + function + query));
        } catch (JSONException e) {
            return;
        }
        synchronized (FILES) {
            AtomicFile file = file(c, symbol);
            FileOutputStream out = null;
            try {
                out = file.startWrite();
                out.write(state.toString().getBytes(StandardCharsets.UTF_8));
                file.finishWrite(out);
            } catch (IOException e) {
                if (out != null) file.failWrite(out);
            }
        }
    }
}
