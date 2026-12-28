package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;

/** Reparto del cupo diario de Twelve Data entre widgets, alertas y app. */
final class Reserve {
    private static long day() {
        return System.currentTimeMillis() / 86_400_000L;
    }

    /** Lo que necesitan en un día los widgets y las alertas; la app no puede tocarlo. */
    static int total(Context context) {
        int total = alerts(context);
        for (int id : Widgets.allIds(context)) {
            Kind kind = Widgets.kindOf(context, id);
            Config config = Store.config(context, id);
            if (kind != null && config != null) total += widget(context, kind, config);
        }
        return total;
    }

    static void saveAppUsed(Context context, int used) {
        Store.prefs(context).edit().putLong("appUsedDay", day()).putInt("appUsed", used).apply();
    }

    static int appUsed(Context context) {
        return Store.prefs(context).getLong("appUsedDay", 0) == day() ? Store.prefs(context).getInt("appUsed", 0) : 0;
    }

    static int widget(Context context, Kind kind, Config config) {
        // va con Alpha Vantage, no con Twelve Data
        if (kind == Kind.VALUATION) return 0;
        boolean history = config.period == Calc.Period.CHART || config.period == Calc.Period.D7
                || config.period == Calc.Period.D30;
        int stocks = 0;
        for (int i = 0; i < Math.min(kind.maxSymbols, config.symbols.size()); i++) {
            String symbol = config.symbols.get(i);
            // Toronto con EODHD no gasta de Twelve Data si no hace falta histórico
            boolean eodhd = symbol.startsWith(Config.CA_STOCK_PREFIX) && Toronto.configured(context);
            if (Config.isStock(symbol) && (history || !eodhd)) stocks++;
        }
        boolean chart = kind.bars > 0 && !(kind == Kind.LIST && config.mini.equals("none"));
        return Calc.dailyStockCalls(stocks, config.refreshMin, chart, config.period);
    }

    /** Si cabe una alerta más de este símbolo sin quitar cupo a los widgets. */
    static boolean fitsAlert(Context context, String symbol) {
        boolean eodhd = symbol.startsWith(Config.CA_STOCK_PREFIX) && Toronto.configured(context);
        if (!Config.isStock(symbol) || eodhd) return true;
        // una acción que ya tiene alertas no añade consultas
        String saved = Store.prefs(context).getString("alerts", "[]");
        try {
            JSONArray alerts = new JSONArray(saved);
            for (int i = 0; i < alerts.length(); i++) {
                if (symbol.equals(alerts.getJSONObject(i).getString("symbol"))) return true;
            }
        } catch (JSONException e) {
            // sin alertas legibles se cuenta como nueva
        }
        int extra = Calc.dailyStockCalls(1, 15, false, Calc.Period.TODAY);
        return total(context) + appUsed(context) + extra <= Calc.DAILY_QUOTA;
    }

    /** Las alertas gastan de la misma clave: una consulta por acción y ronda. */
    static int alerts(Context context) {
        Set<String> symbols = new HashSet<>();
        try {
            JSONArray alerts = new JSONArray(Store.prefs(context).getString("alerts", "[]"));
            for (int i = 0; i < alerts.length(); i++) {
                String symbol = alerts.getJSONObject(i).getString("symbol");
                boolean eodhd = symbol.startsWith(Config.CA_STOCK_PREFIX) && Toronto.configured(context);
                if (Config.isStock(symbol) && !eodhd) symbols.add(symbol);
            }
        } catch (JSONException e) {
            // sin alertas legibles no hay rondas que contar
        }
        return Calc.dailyStockCalls(symbols.size(), 15, false, Calc.Period.TODAY);
    }
}
