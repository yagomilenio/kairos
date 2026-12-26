package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import org.json.JSONException;
import org.junit.Test;

public class EodhdTest {
    /** Lunes 28-12-2026 a las 9:50 de Toronto. */
    private static final long OPEN = 1798469400000L;

    @Test
    public void parsesQuote() throws JSONException {
        Eodhd.Quote q = Eodhd.parse("{\"timestamp\":1798135200,\"open\":1,\"high\":3,\"low\":0.5,\"close\":2,\"previousClose\":1.5}");
        assertEquals(1798135200000L, q.time);
        assertEquals(2, q.close, 0);
        assertEquals(1.5, q.previousClose, 0);
    }

    @Test
    public void rejectsMissingData() {
        assertThrows(JSONException.class, () -> Eodhd.parse("{\"timestamp\":\"NA\",\"close\":\"NA\"}"));
    }

    @Test
    public void sharesQuotaBetweenSymbols() {
        assertEquals(30 * 60_000L, Eodhd.interval(1, 0, OPEN));
        assertEquals(39 * 60_000L, Eodhd.interval(2, 0, OPEN));
        assertEquals(Long.MAX_VALUE, Eodhd.interval(1, 20, OPEN));
        assertEquals(Long.MAX_VALUE, Eodhd.interval(21, 0, OPEN));
    }
}
