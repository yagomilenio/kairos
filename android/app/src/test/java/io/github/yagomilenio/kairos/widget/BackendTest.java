package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertThrows;

import java.util.Collections;
import org.junit.Test;

public class BackendTest {
    @Test
    public void montaLasUrl() {
        assertEquals("https://api.test/v1/quote?provider=twelvedata&symbol=US%3AAAPL",
                Backend.quoteUrl("https://api.test/", "US%3AAAPL"));
        assertEquals("https://api.test/v1/candles?provider=twelvedata&symbol=US%3AAAPL&interval=1d&limit=1000",
                Backend.candlesUrl("https://api.test", "US%3AAAPL", "1d", 5000));
    }

    @Test
    public void sacaElDiaDeLasDosUltimasVelas() throws Exception {
        String body = "[{\"time\":1,\"open\":9,\"high\":11,\"low\":8,\"close\":10,\"volume\":5},"
                + "{\"time\":2,\"open\":10,\"high\":14,\"low\":9,\"close\":12,\"volume\":6}]";
        assertArrayEquals(new double[] {12, 10, 14, 9}, Backend.today(Backend.candles(body)), 0);
        assertThrows(ApiException.class, () -> Backend.today(Collections.emptyList()));
    }
}
