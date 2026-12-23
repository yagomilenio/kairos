package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.content.SharedPreferences;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Configuración y últimos datos de cada widget, y lo que la app comparte con ellos. */
final class Store {
    static final class Snapshot {
        long updated;
        long stocksAt;
        long checked;
        final List<Asset> assets = new ArrayList<>();

        Asset find(String symbol) {
            for (Asset a : assets) {
                if (a.symbol.equals(symbol)) return a;
            }
            return null;
        }
    }

    private Store() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("kairos_widgets", Context.MODE_PRIVATE);
    }

    static Config config(Context c, int id) {
        String json = prefs(c).getString("w" + id, null);
        if (json == null) return null;
        try {
            return Config.fromJson(json);
        } catch (JSONException | IllegalArgumentException e) {
            return null;
        }
    }

    static void saveConfig(Context c, int id, Config config) {
        prefs(c).edit().putString("w" + id, config.toJson()).apply();
    }

    private static AtomicFile file(Context c, int id) {
        return new AtomicFile(new File(c.getFilesDir(), "widget_" + id + ".json"));
    }

    static Snapshot snapshot(Context c, int id) {
        try {
            JSONObject o = new JSONObject(new String(file(c, id).readFully(), StandardCharsets.UTF_8));
            Snapshot s = new Snapshot();
            s.updated = o.getLong("updated");
            s.stocksAt = o.optLong("stocksAt");
            s.checked = o.optLong("checked");
            JSONArray rows = o.getJSONArray("assets");
            for (int i = 0; i < rows.length(); i++) s.assets.add(Asset.fromJson(rows.getJSONObject(i)));
            return s;
        } catch (IOException | JSONException e) {
            return null;
        }
    }

    static synchronized void saveSnapshot(Context c, int id, Snapshot s) {
        AtomicFile f = file(c, id);
        FileOutputStream out = null;
        try {
            JSONArray rows = new JSONArray();
            for (Asset a : s.assets) rows.put(a.toJson());
            byte[] bytes = new JSONObject().put("updated", s.updated).put("stocksAt", s.stocksAt).put("checked", s.checked).put("assets", rows).toString()
                    .getBytes(StandardCharsets.UTF_8);
            out = f.startWrite();
            out.write(bytes);
            f.finishWrite(out);
        } catch (IOException | JSONException e) {
            if (out != null) f.failWrite(out);
        }
    }

    static void delete(Context c, int id) {
        prefs(c).edit().remove("w" + id).apply();
        file(c, id).delete();
    }

    static String twelveKey(Context c) {
        return prefs(c).getString("twelveKey", "");
    }

    /** Símbolos que la app tiene en su lista, como sugerencias al configurar. */
    static List<String> appSymbols(Context c) {
        List<String> out = new ArrayList<>();
        for (String s : prefs(c).getString("appSymbols", "").split(",")) {
            if (!s.isEmpty()) out.add(s);
        }
        return out;
    }
}
