package io.github.yagomilenio.kairos.widget;

import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Date;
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

    /** Sesión regular de la bolsa del símbolo. Solo NYSE y Toronto tienen festivos; ninguna, cierres anticipados. */
    static boolean marketOpen(String symbol, long now) {
        Markets.Market market = Markets.of(symbol);
        Calendar c = Calendar.getInstance(zone(market), Locale.ROOT);
        c.setTimeInMillis(now);
        int day = c.get(Calendar.DAY_OF_WEEK);
        int minute = c.get(Calendar.HOUR_OF_DAY) * 60 + c.get(Calendar.MINUTE);
        boolean toronto = symbol.startsWith(Config.CA_STOCK_PREFIX);
        boolean local = market != null && market.zone != null;
        // EODHD sirve Toronto con 20 min de retraso; un minuto más al final para recoger el cierre
        int open = local ? market.open : 9 * 60 + 30;
        int close = local ? market.close : 16 * 60 + (toronto ? 20 : 0);
        if (day == Calendar.SATURDAY || day == Calendar.SUNDAY || minute < open || minute > close + 1) return false;
        return local || (toronto ? !torontoHoliday(c) : !usHoliday(c));
    }

    private static TimeZone zone(Markets.Market market) {
        return TimeZone.getTimeZone(market == null || market.zone == null ? "America/New_York" : market.zone);
    }

    /** Última apertura hasta «now» de las bolsas de estos símbolos; 0 si no hay acciones. */
    static long lastOpen(Iterable<String> symbols, long now) {
        long last = 0;
        for (String symbol : symbols) {
            if (!Config.isStock(symbol)) continue;
            Markets.Market market = Markets.of(symbol);
            int open = market.zone == null ? 9 * 60 + 30 : market.open;
            Calendar c = Calendar.getInstance(zone(market), Locale.ROOT);
            c.setTimeInMillis(now);
            c.set(Calendar.HOUR_OF_DAY, open / 60);
            c.set(Calendar.MINUTE, open % 60);
            c.set(Calendar.SECOND, 0);
            c.set(Calendar.MILLISECOND, 0);
            while (c.getTimeInMillis() > now || !marketOpen(symbol, c.getTimeInMillis())) c.add(Calendar.DAY_OF_MONTH, -1);
            last = Math.max(last, c.getTimeInMillis());
        }
        return last;
    }

    /** La hora en la zona del móvil, con la fecha delante si no es de hoy. */
    static String openLabel(long open, long now, TimeZone zone) {
        boolean today = open >= periodStart(Period.TODAY, now, zone);
        SimpleDateFormat format = new SimpleDateFormat(today ? "HH:mm" : "dd/MM HH:mm", Locale.ROOT);
        format.setTimeZone(zone);
        return L.tr("Apertura ", "Opened ") + format.format(new Date(open));
    }

    /**
     * Tiempo de mercado entre «from» y «t», en medias horas (negativo si t es anterior). La gráfica no deja hueco
     * por noches ni festivos, así que una línea inclinada de una acción avanza solo con la bolsa abierta.
     */
    static double tradingPosition(String symbol, long from, long t) {
        if (!Config.isStock(symbol)) return t - from;
        if (t < from) return -tradingPosition(symbol, t, from);
        long slot = 1_800_000L;
        double open = 0;
        for (long at = from; at < t; at += slot) {
            long len = Math.min(slot, t - at);
            if (marketOpen(symbol, at + len / 2)) open += (double) len / slot;
        }
        return open;
    }

    static boolean anyMarketOpen(Iterable<String> symbols, long now) {
        for (String symbol : symbols) {
            if (Config.isStock(symbol) && marketOpen(symbol, now)) return true;
        }
        return false;
    }

    /** Festivos de NYSE. Solo vale para días entre semana. */
    private static boolean usHoliday(Calendar c) {
        int month = c.get(Calendar.MONTH);
        int date = c.get(Calendar.DAY_OF_MONTH);
        boolean monday = c.get(Calendar.DAY_OF_WEEK) == Calendar.MONDAY;
        int week = (date - 1) / 7 + 1;
        // Año Nuevo en sábado no se traslada al viernes
        return month == Calendar.JANUARY && (date == 1 || monday && (date == 2 || week == 3))
                || month == Calendar.FEBRUARY && monday && week == 3
                || goodFriday(c)
                || month == Calendar.MAY && monday && date >= 25
                || month == Calendar.JUNE && observed(c, 19)
                || month == Calendar.JULY && observed(c, 4)
                || month == Calendar.SEPTEMBER && monday && week == 1
                || month == Calendar.NOVEMBER && c.get(Calendar.DAY_OF_WEEK) == Calendar.THURSDAY && week == 4
                || month == Calendar.DECEMBER && observed(c, 25);
    }

    /** Festivos de la bolsa de Toronto. Solo vale para días entre semana. */
    static boolean torontoHoliday(Calendar c) {
        int month = c.get(Calendar.MONTH);
        int date = c.get(Calendar.DAY_OF_MONTH);
        int day = c.get(Calendar.DAY_OF_WEEK);
        boolean monday = day == Calendar.MONDAY;
        int week = (date - 1) / 7 + 1;
        return month == Calendar.JANUARY && (date == 1 || monday && date <= 3)
                || month == Calendar.FEBRUARY && monday && week == 3
                || goodFriday(c)
                || month == Calendar.MAY && monday && date >= 18 && date <= 24
                || month == Calendar.JULY && (date == 1 || monday && date <= 3)
                || month == Calendar.AUGUST && monday && week == 1
                || month == Calendar.SEPTEMBER && monday && week == 1
                || month == Calendar.OCTOBER && monday && week == 2
                // Navidad y el 26: si caen en fin de semana pasan al lunes o al martes
                || month == Calendar.DECEMBER && (date == 25 || date == 26
                        || (date == 27 || date == 28) && (monday || day == Calendar.TUESDAY));
    }

    /** Festivo de fecha fija en EE. UU.: en sábado pasa al viernes y en domingo al lunes. */
    private static boolean observed(Calendar c, int holiday) {
        int date = c.get(Calendar.DAY_OF_MONTH);
        int day = c.get(Calendar.DAY_OF_WEEK);
        return date == holiday
                || date == holiday - 1 && day == Calendar.FRIDAY
                || date == holiday + 1 && day == Calendar.MONDAY;
    }

    /** Dos días antes del domingo de Pascua (cómputo gregoriano). */
    private static boolean goodFriday(Calendar c) {
        int year = c.get(Calendar.YEAR);
        int a = year % 19, b = year / 100, d = year % 100;
        int h = (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
        int l = (32 + 2 * (b % 4) + 2 * (d / 4) - h - d % 4) % 7;
        int n = h + l - 7 * ((a + 11 * h + 22 * l) / 451) + 114;
        Calendar friday = (Calendar) c.clone();
        friday.set(year, n / 31 - 1, n % 31 + 1);
        friday.add(Calendar.DAY_OF_MONTH, -2);
        return friday.get(Calendar.DAY_OF_YEAR) == c.get(Calendar.DAY_OF_YEAR);
    }

    /**
     * ¿Toca volver a pedir las acciones? Con la bolsa cerrada solo se recoge el cierre y, después, una vez
     * cada 6 h (por si hubo una sesión sin consultar). «complete»: no falta ni falló ninguna acción.
     */
    static boolean stocksDue(boolean complete, long last, long now, Iterable<String> symbols) {
        long age = now - last;
        if (age < 14 * 60_000L) return false;
        return !complete || age >= 6 * 3_600_000L || anyMarketOpen(symbols, now) || anyMarketOpen(symbols, last);
    }

    /** ¿Toca pedir este valor? «pending»: le falta el cierre, y la caché de EODHD ya limita sus descargas. */
    static boolean priceDue(boolean stocksDue, boolean pending, int refreshMin, String symbol, long now) {
        return stocksDue || pending || (refreshMin < 15 && marketOpen(symbol, now));
    }

    static final int DAILY_QUOTA = 800;

    /**
     * Consultas a Twelve Data en un día de bolsa de un widget, por lo alto: vueltas completas como mucho cada
     * 15 min en la sesión de 390 min y tres con la bolsa cerrada; por debajo de 15 min, además, una por acción
     * en cada vuelta intermedia. A mano devuelve 0.
     */
    static int dailyStockCalls(int stocks, int refreshMin, boolean chart, Period period) {
        if (refreshMin <= 0) return 0;
        int full = 390 / Math.max(15, refreshMin) + 1 + 3;
        int quick = refreshMin < 15 ? 390 / refreshMin - 390 / 15 : 0;
        return stocks * (full * (chart && period != Period.CHART ? 2 : 1) + quick);
    }

    /** Alertas de acciones: en sesión siempre; cerrada, hasta recoger el cierre y después cada 6 h. */
    static boolean alertStocksDue(long last, long now, Iterable<String> symbols) {
        return anyMarketOpen(symbols, now) || anyMarketOpen(symbols, last) || now - last >= 6 * 3_600_000L;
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

    private static DecimalFormat localized(String pattern) {
        Locale locale = Locale.forLanguageTag(L.tr("es-ES", "en-GB"));
        return new DecimalFormat(pattern, DecimalFormatSymbols.getInstance(locale));
    }

    static String price(double p) {
        double a = Math.abs(p);
        if (a >= 1000) return localized("#,##0").format(p);
        if (a >= 10) return localized("0.00").format(p);
        if (a >= 1) return localized("0.0000").format(p);
        return localized("0.##############").format(new java.math.BigDecimal(p).round(new java.math.MathContext(4)));
    }

    /** Signo de una variación tal como se enseña: 0 si con dos decimales se queda en cero. */
    static int sign(double v) {
        return Math.abs(v) < 0.005 ? 0 : v > 0 ? 1 : -1;
    }

    static String pct(double v) {
        int sign = sign(v);
        return (sign > 0 ? "+" : "") + localized("0.00").format(sign == 0 ? 0 : v) + "%";
    }
}
