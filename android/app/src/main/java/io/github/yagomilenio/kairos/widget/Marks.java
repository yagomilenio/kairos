package io.github.yagomilenio.kairos.widget;

import org.json.JSONException;
import org.json.JSONObject;

/** Dibujos de la app sobre la gráfica del widget. */
final class Marks {
    /** Deja en cfg los dibujos del símbolo del widget, si los ha pedido. */
    static void attach(Config cfg, String all) {
        cfg.marks = null;
        if (!cfg.drawings || cfg.symbols.isEmpty()) return;
        try {
            cfg.marks = new JSONObject(all).optJSONArray(cfg.symbols.get(0).toUpperCase(java.util.Locale.ROOT));
        } catch (JSONException e) {
            // sin dibujos antes que sin widget
        }
    }

    static long intervalMs(String interval) {
        switch (interval) {
            case "15m":
                return 900_000L;
            case "4h":
                return 14_400_000L;
            case "1d":
                return 86_400_000L;
            case "1w":
                return 604_800_000L;
            default:
                return 3_600_000L;
        }
    }

    /** Posición de t en barras, igual que timeToIndex en la web. */
    static double index(long[] times, long iv, long t) {
        int n = times.length;
        if (t <= times[0]) return (double) (t - times[0]) / iv;
        if (t >= times[n - 1]) return n - 1 + (double) (t - times[n - 1]) / iv;
        int lo = 0, hi = n - 1;
        while (hi - lo > 1) {
            int mid = (lo + hi) >>> 1;
            if (times[mid] <= t) lo = mid;
            else hi = mid;
        }
        return lo + (double) (t - times[lo]) / (times[hi] - times[lo]);
    }
}
