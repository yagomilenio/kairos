package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.List;
import java.util.TimeZone;
import org.junit.Test;

public class CalcTest {
    // 2026-12-22T23:30:00Z
    private static final long NOW = 1797982200000L;

    @Test
    public void todayStartsAtLocalMidnightAndUtcAtUtcMidnight() {
        TimeZone madrid = TimeZone.getTimeZone("Europe/Madrid");
        long utc = Calc.periodStart(Calc.Period.TODAY_UTC, NOW, madrid);
        assertEquals(0, utc % Calc.DAY);
        assertEquals(NOW - 84_600_000L, utc);
        // en Madrid ya es día 23: la medianoche local fue hace 30 minutos
        assertEquals(NOW - 1_800_000L, Calc.periodStart(Calc.Period.TODAY, NOW, madrid));
        assertEquals(NOW - 7 * Calc.DAY, Calc.periodStart(Calc.Period.D7, NOW, madrid));
        assertThrows(IllegalArgumentException.class, () -> Calc.periodStart(Calc.Period.CHART, NOW, madrid));
    }

    @Test
    public void formatsInEnglish() {
        L.force("en");
        try {
            assertEquals("97,412", Calc.price(97412.3));
            assertEquals("248.30", Calc.price(248.3));
            assertEquals("0.00001235", Calc.price(0.000012345678));
            assertEquals("+2.14%", Calc.pct(2.14));
            // 2026-09-05T12:00:00Z
            assertEquals("5 Sep", Api.day(1788609600000L, TimeZone.getTimeZone("UTC")));
        } finally {
            L.force(null);
        }
        assertEquals("05/09", Api.day(1788609600000L, TimeZone.getTimeZone("UTC")));
    }

    @Test
    public void formatsInSpanish() {
        assertEquals("97.412", Calc.price(97412.3));
        assertEquals("2.549.400", Calc.price(2549400));
        assertEquals("248,30", Calc.price(248.3));
        assertEquals("0,00001235", Calc.price(0.000012345678));
        assertEquals("+2,14%", Calc.pct(2.14));
        assertEquals("-0,82%", Calc.pct(-0.82));
        for (double zero : new double[] {0, -0.0, 0.001, -0.001}) {
            assertEquals("0,00%", Calc.pct(zero));
            assertEquals(0, Calc.sign(zero));
        }
        assertEquals(1, Calc.sign(0.01));
        assertEquals(-1, Calc.sign(-0.01));
        assertEquals(10, Calc.changePct(110, 100), 1e-9);
        assertEquals(0, Calc.changePct(110, 0), 1e-9);
    }

    @Test
    public void indicators() {
        double[] x = {1, 2, 3, 4, 5};
        assertTrue(Double.isNaN(Calc.sma(x, 3)[1]));
        assertEquals(4, Calc.sma(x, 3)[4], 1e-9);
        assertEquals(4, Calc.ema(x, 3)[4], 1e-9);
        assertEquals(100, Calc.rsi(x, 3)[4], 1e-9);
        double[][] bands = Calc.bollinger(x, 3, 2);
        assertEquals(8, bands[0][4] + bands[1][4], 1e-9);
    }

    @Test
    public void heikinAshi() {
        List<Bar> out = Calc.heikinAshi(Arrays.asList(new Bar(0, 10, 14, 9, 13, 1), new Bar(1, 13, 15, 12, 14, 1)));
        assertEquals(11.5, out.get(0).o, 1e-9);
        assertEquals(11.5, out.get(0).c, 1e-9);
        assertEquals(11.5, out.get(1).o, 1e-9);
        assertEquals(13.5, out.get(1).c, 1e-9);
    }

    @Test
    public void parsesBothSources() throws Exception {
        Bar k = Parse.klines("[[1000,\"1\",\"3\",\"0.5\",\"2\",\"10\",1999]]").get(0);
        assertEquals(2, k.c, 1e-9);
        List<Bar> s = Parse.series("{\"values\":["
                + "{\"datetime\":\"2026-12-22\",\"open\":\"2\",\"high\":\"2\",\"low\":\"2\",\"close\":\"2\"},"
                + "{\"datetime\":\"2026-12-21\",\"open\":\"1\",\"high\":\"1\",\"low\":\"1\",\"close\":\"1\"}]}");
        assertEquals(1, s.get(0).c, 1e-9);
        ApiException e = assertThrows(ApiException.class, () -> Parse.quote("{\"status\":\"error\",\"code\":429}"));
        assertEquals("Sin cuota de Twelve Data", e.getMessage());
    }

    @Test
    public void keepsTheSameDigitsAsTheWeb() {
        assertEquals("2,3456", Calc.price(2.3456));
        assertEquals("12,35", Calc.price(12.3456));
        assertEquals("0,000000004123", Calc.price(0.000000004123));
    }

    @Test
    public void cuentaLasConsultasDeUnRefrescoRapido() {
        assertEquals(60, Calc.dailyStockCalls(1, 15, true, Calc.Period.TODAY));
        assertEquals(424, Calc.dailyStockCalls(1, 1, true, Calc.Period.TODAY));
        assertEquals(796, Calc.dailyStockCalls(4, 2, false, Calc.Period.TODAY));
        assertEquals(17, Calc.dailyStockCalls(1, 30, true, Calc.Period.CHART));
        assertEquals(0, Calc.dailyStockCalls(3, 0, true, Calc.Period.TODAY));
    }

    @Test
    public void soloLosFallosTransitoriosAdelantanElReintento() {
        for (int code : new int[] {429, 500, 401, 404}) {
            String body = "{\"status\":\"error\",\"code\":" + code + "}";
            ApiException e = assertThrows(ApiException.class, () -> Parse.quote(body));
            assertEquals(code == 429 || code == 500, e.temporary);
        }
    }
}
