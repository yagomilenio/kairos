package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertThrows;

import java.io.IOException;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.json.JSONObject;
import org.junit.Test;

public class AlertSyncTest {
    private final List<String> calls = new ArrayList<>();
    private final ArrayDeque<AlertSync.Reply> replies = new ArrayDeque<>();
    private String saved;

    private final AlertSync.State state = new AlertSync.State() {
        @Override
        public String load() {
            return saved;
        }

        @Override
        public void save(String json) {
            saved = json;
        }
    };

    private List<JSONObject> round(JSONObject... active) throws Exception {
        return AlertSync.round("https://api.test/", Arrays.asList(active), state, (method, url, token, body) -> {
            calls.add(method + " " + url.substring("https://api.test".length()));
            return replies.remove();
        });
    }

    private void reply(int status, String body) {
        replies.add(new AlertSync.Reply(status, body));
    }

    private static JSONObject alert(String symbol) throws Exception {
        return new JSONObject().put("id", "a").put("symbol", symbol).put("dir", "above").put("price", 10);
    }

    @Test
    public void sinAlertasNoRegistra() throws Exception {
        assertEquals(Collections.emptyList(), round());
        assertEquals(Collections.emptyList(), calls);
        assertNull(saved);
    }

    @Test
    public void registraCreaRecogeElDisparoYBorra() throws Exception {
        reply(201, "{\"token\":\"t\"}");
        reply(200, "[]");
        reply(201, "{\"id\":\"r1\"}");
        round(alert("BTCUSDT"));
        reply(200, "[{\"id\":\"r1\",\"triggeredAt\":5}]");
        assertEquals(1, round(alert("BTCUSDT")).size());
        reply(200, "[{\"id\":\"r1\",\"triggeredAt\":5}]");
        reply(204, "");
        round();
        assertEquals(Arrays.asList("POST /v1/devices", "GET /v1/alerts", "POST /v1/alerts", "GET /v1/alerts",
                "GET /v1/alerts", "DELETE /v1/alerts/r1"), calls);
    }

    @Test
    public void enTorontoPruebaElSiguienteProveedor() throws Exception {
        reply(201, "{\"token\":\"t\"}");
        reply(200, "[]");
        reply(400, "");
        reply(201, "{\"id\":\"r1\"}");
        round(alert(Config.CA_STOCK_PREFIX + "SHOP"));
        assertEquals(4, calls.size());
        assertEquals("r1", new JSONObject(saved).getJSONObject("ids").getString("a"));
    }

    @Test
    public void conTokenDesconocidoLoOlvida() {
        saved = "{\"url\":\"https://api.test\",\"token\":\"viejo\",\"ids\":{}}";
        reply(401, "");
        assertThrows(IOException.class, () -> round(alert("BTCUSDT")));
        assertNull(saved);
    }
}
