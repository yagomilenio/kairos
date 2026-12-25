package io.github.yagomilenio.kairos.widget;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/** Cálculos sin dependencias de Android. */
final class Calc {
    static final long DAY = 86_400_000L;

    /** Periodo sobre el que se mide la variación, independiente de la temporalidad de la gráfica. */
    enum Period {
        TODAY, TODAY_UTC, H24, D7, D30, CHART
    }

    private Calc() {}

    /** Inicio del periodo. CHART no tiene inicio propio: lo marcan las velas de la gráfica. */
    static long periodStart(Period p, long now, TimeZone zone) {
        switch (p) {
            case TODAY: {
                Calendar c = Calendar.getInstance(zone, Locale.ROOT);
                c.setTimeInMillis(now);
                c.set(Calendar.HOUR_OF_DAY, 0);
                c.set(Calendar.MINUTE, 0);
                c.set(Calendar.SECOND, 0);
                c.set(Calendar.MILLISECOND, 0);
                return c.getTimeInMillis();
            }
            case TODAY_UTC:
                return now - Math.floorMod(now, DAY);
            case H24:
                return now - DAY;
            case D7:
                return now - 7 * DAY;
            case D30:
                return now - 30 * DAY;
            default:
                throw new IllegalArgumentException("CHART no tiene inicio");
        }
    }

    /** Vela con la que recorrer el periodo sin pasar de las 1000 que da Binance por consulta. */
    static String periodInterval(Period p) {
        return p == Period.D7 ? "1h" : p == Period.D30 ? "4h" : "15m";
    }

    /** Sesión regular de la bolsa de EE. UU.; no tiene en cuenta los festivos. */
    static boolean usMarketOpen(long now) {
        Calendar c = Calendar.getInstance(TimeZone.getTimeZone("America/New_York"), Locale.ROOT);
        c.setTimeInMillis(now);
        int day = c.get(Calendar.DAY_OF_WEEK);
        int minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        // un minuto más al final para recoger el cierre
        return day != Calendar.SATURDAY && day != Calendar.SUNDAY && minute >= 9 * 60 + 30 && minute <= 16 * 60 + 1;
    }

    /**
     * ¿Toca volver a pedir las acciones? Con la bolsa cerrada solo se recoge el cierre y, después, una vez
     * cada 6 h (por si hubo una sesión sin consultar). «complete»: no falta ni falló ninguna acción.
     */
    static boolean stocksDue(boolean complete, long last, long now) {
        long age = now - last;
        if (age < 14 * 60_000L) return false;
        return !complete || age >= 6 * 3_600_000L || usMarketOpen(now) || usMarketOpen(last);
    }

    /**
     * Consultas a Twelve Data en una sesión de 390 min de un widget que refresca cada menos de 15 min: una
     * por acción y vuelta. Con 15 o más, o a mano, devuelve 0: no hay consultas extra de precio.
     */
    static int quickStockCalls(int stocks, int refreshMin) {
        return refreshMin > 0 && refreshMin < 15 ? stocks * (390 / refreshMin) : 0;
    }

    /** Alertas de acciones: en sesión siempre; cerrada, hasta recoger el cierre y después cada 6 h. */
    static boolean alertStocksDue(long last, long now) {
        return usMarketOpen(now) || usMarketOpen(last) || now - last >= 6 * 3_600_000L;
    }

    /** Los intervalos que no son múltiplos de 15 necesitan la alarma: la tarea periódica no los cumple. */
    static boolean needsAlarm(int refreshMin) {
        return refreshMin > 0 && refreshMin % 15 != 0;
    }

    /** El margen evita que una pasada que llega un poco antes se salte la vuelta. */
    static boolean due(int refreshMin, long last, long now) {
        long margin = needsAlarm(refreshMin) ? 30_000 : 60_000;
        return refreshMin > 0 && now - last >= refreshMin * 60_000L - margin;
    }

    static double changePct(double price, double ref) {
        return ref > 0 ? (price - ref) / ref * 100 : 0;
    }

    static List<Bar> heikinAshi(List<Bar> bars) {
        List<Bar> out = new ArrayList<>(bars.size());
        double open = 0, close = 0;
        for (int i = 0; i < bars.size(); i++) {
            Bar b = bars.get(i);
            open = i == 0 ? (b.o + b.c) / 2 : (open + close) / 2;
            close = (b.o + b.h + b.l + b.c) / 4;
            out.add(new Bar(b.t, open, Math.max(b.h, Math.max(open, close)), Math.min(b.l, Math.min(open, close)), close, b.v));
        }
        return out;
    }

    static double[] closes(List<Bar> bars) {
        double[] out = new double[bars.size()];
        for (int i = 0; i < out.length; i++) out[i] = bars.get(i).c;
        return out;
    }

    private static double[] empty(int n) {
        double[] out = new double[n];
        Arrays.fill(out, Double.NaN);
        return out;
    }

    static double[] sma(double[] x, int n) {
        double[] out = empty(x.length);
        double sum = 0;
        for (int i = 0; i < x.length; i++) {
            sum += x[i];
            if (i >= n) sum -= x[i - n];
            if (i >= n - 1) out[i] = sum / n;
        }
        return out;
    }

    /** Sembrada con la media de los n primeros valores. */
    static double[] ema(double[] x, int n) {
        double[] out = empty(x.length);
        if (x.length < n) return out;
        double sum = 0;
        for (int i = 0; i < n; i++) sum += x[i];
        double prev = sum / n, k = 2.0 / (n + 1);
        out[n - 1] = prev;
        for (int i = n; i < x.length; i++) {
            prev += (x[i] - prev) * k;
            out[i] = prev;
        }
        return out;
    }

    /** {superior, inferior}: media de n velas más y menos mult desviaciones típicas. */
    static double[][] bollinger(double[] x, int n, double mult) {
        double[] mid = sma(x, n), up = empty(x.length), down = empty(x.length);
        for (int i = n - 1; i < x.length; i++) {
            double sq = 0;
            for (int j = i - n + 1; j <= i; j++) sq += (x[j] - mid[i]) * (x[j] - mid[i]);
            double d = mult * Math.sqrt(sq / n);
            up[i] = mid[i] + d;
            down[i] = mid[i] - d;
        }
        return new double[][] {up, down};
    }

    /** RSI con el suavizado de Wilder. */
    static double[] rsi(double[] x, int n) {
        double[] out = empty(x.length);
        if (x.length <= n) return out;
        double gain = 0, loss = 0;
        for (int i = 1; i < x.length; i++) {
            double d = x[i] - x[i - 1];
            double g = Math.max(d, 0), l = Math.max(-d, 0);
            if (i <= n) {
                gain += g / n;
                loss += l / n;
            } else {
                gain = (gain * (n - 1) + g) / n;
                loss = (loss * (n - 1) + l) / n;
            }
            if (i >= n) out[i] = loss == 0 ? (gain == 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
        }
        return out;
    }

    private static DecimalFormat spanish(String pattern) {
        return new DecimalFormat(pattern, DecimalFormatSymbols.getInstance(new Locale("es", "ES")));
    }

    static String price(double p) {
        double a = Math.abs(p);
        if (a >= 1000) return spanish("#,##0").format(p);
        if (a >= 10) return spanish("0.00").format(p);
        if (a >= 1) return spanish("0.0000").format(p);
        return spanish("0.##############").format(new java.math.BigDecimal(p).round(new java.math.MathContext(4)));
    }

    /** Signo de una variación tal como se enseña: 0 si con dos decimales se queda en cero. */
    static int sign(double v) {
        return Math.abs(v) < 0.005 ? 0 : v > 0 ? 1 : -1;
    }

    static String pct(double v) {
        int sign = sign(v);
        return (sign > 0 ? "+" : "") + spanish("0.00").format(sign == 0 ? 0 : v) + "%";
    }
}
