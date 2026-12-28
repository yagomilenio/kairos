package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;

import java.util.ArrayList;
import java.util.List;
import org.json.JSONObject;
import org.junit.Test;

public class FundamentalsTest {
    private static String body(String function) {
        if (function.equals("SPLITS")) return "{\"data\":[]}";
        if (function.equals("EARNINGS")) {
            StringBuilder rows = new StringBuilder();
            for (int month = 12; month >= 3; month -= 3) {
                rows.append(String.format("{\"reportedDate\":\"2025-%02d-15\",\"reportedEPS\":\"1\"},", month));
            }
            return "{\"quarterlyEarnings\":[" + rows.substring(0, rows.length() - 1) + "]}";
        }
        return "{\"Monthly Time Series\":{\"2026-01-30\":{\"4. close\":\"80\"}}}";
    }

    @Test
    public void calculaYNoRepiteConsultasEnElDia() throws Exception {
        JSONObject state = new JSONObject();
        List<String> calls = new ArrayList<>();
        Fundamentals.Source source = f -> {
            calls.add(f);
            return body(f);
        };
        assertEquals(20, Fundamentals.load(state, 1_000_000_000L, source).points.get(0).pe, 1e-9);
        Fundamentals.load(state, 1_000_060_000L, source);
        assertEquals(3, calls.size());
    }

    @Test
    public void trasUnAvisoDeCupoNoSigueGastando() throws Exception {
        JSONObject state = new JSONObject();
        List<String> calls = new ArrayList<>();
        Fundamentals.Source source = f -> {
            calls.add(f);
            return "{\"Information\":\"25 requests per day\"}";
        };
        assertFalse(Fundamentals.load(state, 1_000_000_000L, source).error.isEmpty());
        Fundamentals.load(state, 1_000_060_000L, source);
        assertEquals(1, calls.size());
    }
}
