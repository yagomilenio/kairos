package io.github.yagomilenio.kairos.widget;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Ajustes de un widget. «interval» es la vela de la gráfica; «period», sobre qué se mide la variación. */
final class Config {
    static final String STOCK_PREFIX = "US:";
    /** Toronto (TSX), en dólares canadienses. */
    static final String CA_STOCK_PREFIX = "CA:";

    final List<String> symbols = new ArrayList<>();
    String interval = "1h";
    Calc.Period period = Calc.Period.TODAY;
    /** candle, line, area o heikin */
    String chart = "candle";
    /** Minigráfica de la lista: none, line o candle */
    String mini = "line";
    boolean sma, ema, bollinger, volume, rsi;
    /** Líneas y marcas dibujadas en la app. */
    boolean drawings;
    /** Hora a la que abrió la bolsa; solo para acciones. */
    boolean openTime;
    /** No se guarda: se rellena al pintar. */
    org.json.JSONArray marks;
    /** light, dark o system */
    String theme = "light";
    /** Minutos entre actualizaciones; 0 = solo a mano. */
    int refreshMin = 15;

    static boolean isStock(String symbol) {
        return Markets.of(symbol) != null;
    }

    static String label(String symbol) {
        if (symbol.startsWith(STOCK_PREFIX)) return symbol.substring(STOCK_PREFIX.length());
        if (symbol.startsWith(CA_STOCK_PREFIX)) return symbol.substring(CA_STOCK_PREFIX.length()) + ".TO";
        if (isStock(symbol)) return symbol.substring(3) + "." + symbol.substring(0, 2);
        for (String quote : new String[] {"USDT", "USDC", "FDUSD", "EUR", "TRY", "BTC"}) {
            if (symbol.length() > quote.length() && symbol.endsWith(quote)) {
                return symbol.substring(0, symbol.length() - quote.length()) + "/" + quote;
            }
        }
        return symbol;
    }

    String toJson() {
        try {
            return new JSONObject()
                    .put("symbols", new JSONArray(symbols))
                    .put("interval", interval)
                    .put("period", period.name())
                    .put("chart", chart)
                    .put("mini", mini)
                    .put("sma", sma)
                    .put("ema", ema)
                    .put("bollinger", bollinger)
                    .put("volume", volume)
                    .put("rsi", rsi)
                    .put("drawings", drawings)
                    .put("openTime", openTime)
                    .put("theme", theme)
                    .put("refreshMin", refreshMin)
                    .toString();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    static Config fromJson(String json) throws JSONException {
        JSONObject o = new JSONObject(json);
        Config c = new Config();
        JSONArray s = o.getJSONArray("symbols");
        for (int i = 0; i < s.length(); i++) c.symbols.add(s.getString(i));
        c.interval = o.optString("interval", c.interval);
        c.period = Calc.Period.valueOf(o.optString("period", c.period.name()));
        c.chart = o.optString("chart", c.chart);
        c.mini = o.optString("mini", c.mini);
        c.sma = o.optBoolean("sma");
        c.ema = o.optBoolean("ema");
        c.bollinger = o.optBoolean("bollinger");
        c.volume = o.optBoolean("volume");
        c.rsi = o.optBoolean("rsi");
        c.drawings = o.optBoolean("drawings");
        c.openTime = o.optBoolean("openTime");
        c.theme = o.optString("theme", c.theme);
        c.refreshMin = o.optInt("refreshMin", c.refreshMin);
        return c;
    }
}
