package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.Instant;
import org.junit.Test;

public class MarketTest {
    private static boolean open(String utc) {
        return Calc.usMarketOpen(Instant.parse(utc).toEpochMilli());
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
        return Calc.alertStocksDue(Instant.parse(last).toEpochMilli(), Instant.parse(now).toEpochMilli());
    }

    @Test
    public void alertsStillGetTheCloseWhenTheTaskRunsLate() {
        // última consulta en sesión y la siguiente dos horas después del cierre
        assertTrue(due("2026-12-23T20:45:00Z", "2026-12-23T23:00:00Z"));
        // el cierre ya recogido no se vuelve a pedir enseguida
        assertFalse(due("2026-12-23T23:00:00Z", "2026-12-23T23:15:00Z"));
        assertTrue(due("2026-12-23T23:00:00Z", "2026-12-24T05:00:00Z"));
    }
}
