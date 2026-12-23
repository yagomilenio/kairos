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
}
