package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.TimeZone;
import org.junit.Test;

public class MarketTest {
    private static boolean open(String utc) {
        return Calc.marketOpen("US:AAPL", Instant.parse(utc).toEpochMilli());
    }

    @Test
    public void followsNewYorkSession() {
        assertTrue(open("2026-12-23T15:00:00Z"));
        assertFalse(open("2026-12-23T14:00:00Z"));
        assertFalse(open("2026-12-23T22:00:00Z"));
        assertFalse(open("2026-12-26T15:00:00Z"));
        // en verano abre una hora UTC antes
        assertTrue(open("2026-07-01T13:45:00Z"));
    }

    private static boolean due(String last, String now) {
        return Calc.alertStocksDue(Instant.parse(last).toEpochMilli(), Instant.parse(now).toEpochMilli(),
                Collections.singletonList("US:AAPL"));
    }

    @Test
    public void alertsStillGetTheCloseWhenTheTaskRunsLate() {
        // última consulta en sesión y la siguiente dos horas después del cierre
        assertTrue(due("2026-12-23T20:45:00Z", "2026-12-23T23:00:00Z"));
        // el cierre ya recogido no se vuelve a pedir enseguida
        assertFalse(due("2026-12-23T23:00:00Z", "2026-12-23T23:15:00Z"));
        assertTrue(due("2026-12-23T23:00:00Z", "2026-12-24T05:00:00Z"));
    }

    private static long lastOpen(String now, String... symbols) {
        return Calc.lastOpen(Arrays.asList(symbols), Instant.parse(now).toEpochMilli());
    }

    private static long at(String utc) {
        return Instant.parse(utc).toEpochMilli();
    }

    @Test
    public void findsTheLastOpening() {
        assertEquals(at("2026-12-23T14:30:00Z"), lastOpen("2026-12-23T15:00:00Z", "US:AAPL"));
        // antes de abrir, la del día anterior
        assertEquals(at("2026-12-22T14:30:00Z"), lastOpen("2026-12-23T14:00:00Z", "US:AAPL"));
        // festivo y fin de semana
        assertEquals(at("2026-12-24T14:30:00Z"), lastOpen("2026-12-27T12:00:00Z", "US:AAPL"));
        // Acción de Gracias: cuenta Toronto, que sí abre
        assertEquals(at("2026-11-26T14:30:00Z"), lastOpen("2026-11-26T17:00:00Z", "US:AAPL", "CA:FFH"));
        assertEquals(0, lastOpen("2026-12-23T15:00:00Z", "BTCUSDT"));
    }

    @Test
    public void labelsTheOpeningInLocalTime() {
        TimeZone madrid = TimeZone.getTimeZone("Europe/Madrid");
        long open = at("2026-12-23T14:30:00Z");
        assertTrue(Calc.openLabel(open, at("2026-12-23T18:00:00Z"), madrid).endsWith(" 15:30"));
        assertTrue(Calc.openLabel(open, at("2026-12-24T08:00:00Z"), madrid).endsWith(" 23/12 15:30"));
    }

    /** Días entre semana en los que la bolsa no abre a mediodía, como «MM-dd». */
    private static List<String> closed(String symbol, int year) {
        List<String> days = new ArrayList<>();
        for (LocalDate d = LocalDate.of(year, 1, 1); d.getYear() == year; d = d.plusDays(1)) {
            if (d.getDayOfWeek() == DayOfWeek.SATURDAY || d.getDayOfWeek() == DayOfWeek.SUNDAY) continue;
            long noon = d.atTime(12, 0).atZone(ZoneId.of("America/New_York")).toInstant().toEpochMilli();
            if (!Calc.marketOpen(symbol, noon)) days.add(d.toString().substring(5));
        }
        return days;
    }

    private static void assertHolidays(String symbol, int year, String days) {
        assertEquals(symbol + " " + year, Arrays.asList(days.split(" ")), closed(symbol, year));
    }

    // calendarios publicados por nyse.com y tsx.com
    @Test
    public void closesOnNyseHolidays() {
        assertHolidays("US:AAPL", 2026, "01-01 01-19 02-16 04-03 05-25 06-19 07-03 09-07 11-26 12-25");
        assertHolidays("US:AAPL", 2027, "01-01 01-18 02-15 03-26 05-31 06-18 07-05 09-06 11-25 12-24");
        assertHolidays("US:AAPL", 2028, "01-17 02-21 04-14 05-29 06-19 07-04 09-04 11-23 12-25");
    }

    @Test
    public void closesOnTorontoHolidays() {
        assertHolidays("CA:FFH", 2026, "01-01 02-16 04-03 05-18 07-01 08-03 09-07 10-12 12-25 12-28");
        assertHolidays("CA:FFH", 2027, "01-01 02-15 03-26 05-24 07-01 08-02 09-06 10-11 12-27 12-28");
    }

    @Test
    public void oneOpenMarketIsEnough() {
        // Acción de Gracias de EE. UU.: Toronto sí abre
        long noon = Instant.parse("2026-11-26T17:00:00Z").toEpochMilli();
        assertFalse(Calc.anyMarketOpen(Arrays.asList("US:AAPL", "BTCUSDT"), noon));
        assertTrue(Calc.anyMarketOpen(Arrays.asList("US:AAPL", "CA:FFH"), noon));
    }

    @Test
    public void torontoEsperaElDatoRetrasado() {
        long late = Instant.parse("2026-12-17T21:15:00Z").toEpochMilli();
        org.junit.Assert.assertTrue(Calc.marketOpen("CA:SHOP", late));
        org.junit.Assert.assertFalse(Calc.marketOpen("US:AAPL", late));
        org.junit.Assert.assertFalse(Calc.marketOpen("CA:SHOP", late + 7 * 60_000L));
    }

    @org.junit.Test
    public void otrosMercadosUsanSuHoraLocal() {
        org.junit.Assert.assertTrue(Calc.marketOpen("ES:SAN", Instant.parse("2026-12-29T08:00:00Z").toEpochMilli()));
        org.junit.Assert.assertFalse(Calc.marketOpen("ES:SAN", Instant.parse("2026-12-29T17:00:00Z").toEpochMilli()));
        org.junit.Assert.assertTrue(Calc.marketOpen("JP:7203", Instant.parse("2026-12-29T00:30:00Z").toEpochMilli()));
        org.junit.Assert.assertEquals("SAN.ES", Config.label("ES:SAN"));
    }
}
