package io.github.yagomilenio.kairos.widget;

import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Copia las alertas activas al backend opcional. La evaluación local sigue igual y cubre cualquier fallo. */
final class AlertSync {
    private AlertSync() {}

    static final class Reply {
        final int status;
        final String body;

        Reply(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    interface Http {
        Reply send(String method, String url, String token, String body) throws IOException;
    }

    /** Dónde se guarda el token; fuera de la copia del sistema. */
    interface State {
        String load();

        /** Con null se borra. */
        void save(String json) throws IOException;
    }

    /** Una ronda. Devuelve las alertas que el servidor ha disparado. */
    static List<JSONObject> round(String api, List<JSONObject> active, State store, Http http)
            throws IOException, JSONException {
        String root = api.replaceAll("/+$", "");
        JSONObject state = parse(store.load());
        if (state == null || !root.equals(state.optString("url"))) {
            // sin alertas activas no se registra nada en el servidor
            if (active.isEmpty()) return new ArrayList<>();
            Reply made = expect(201, http.send("POST", root + "/v1/devices", null, ""), store);
            state = new JSONObject().put("url", root)
                    .put("token", new JSONObject(made.body).getString("token"))
                    .put("ids", new JSONObject());
            store.save(state.toString());
        }
        String token = state.getString("token");
        String alerts = root + "/v1/alerts";
        JSONArray rows = new JSONArray(expect(200, http.send("GET", alerts, token, null), store).body);
        Map<String, JSONObject> remote = new HashMap<>();
        for (int i = 0; i < rows.length(); i++) {
            JSONObject row = rows.getJSONObject(i);
            remote.put(row.getString("id"), row);
        }
        JSONObject old = state.getJSONObject("ids");
        JSONObject ids = new JSONObject();
        Set<String> keep = new HashSet<>();
        List<JSONObject> fired = new ArrayList<>();
        List<JSONObject> missing = new ArrayList<>();
        for (JSONObject alert : active) {
            String id = alert.getString("id");
            JSONObject row = remote.get(old.optString(id));
            if (row == null) {
                missing.add(alert);
            } else if (row.has("triggeredAt")) {
                fired.add(alert);
                // se conserva hasta que deje de estar activa: si el aviso no sale, se repite
                ids.put(id, old.getString(id));
                keep.add(old.getString(id));
            } else {
                ids.put(id, old.getString(id));
                keep.add(old.getString(id));
            }
        }
        // borradas, ya avisadas o huérfanas: fuera del servidor para no gastar cupo
        for (String id : remote.keySet()) {
            if (!keep.contains(id)) expect(204, http.send("DELETE", alerts + "/" + id, token, null), store);
        }
        state.put("ids", ids);
        store.save(state.toString());
        for (JSONObject alert : missing) {
            for (String provider : providers(alert.getString("symbol"))) {
                String body = new JSONObject().put("provider", provider)
                        .put("symbol", alert.getString("symbol"))
                        .put("direction", alert.getString("dir"))
                        .put("price", alert.getDouble("price"))
                        .toString();
                Reply made = http.send("POST", alerts, token, body);
                // solo se prueba el siguiente si este servidor no tiene el proveedor
                if (made.status == 400) continue;
                ids.put(alert.getString("id"), new JSONObject(expect(201, made, store).body).getString("id"));
                store.save(state.toString());
                break;
            }
        }
        return fired;
    }

    private static String[] providers(String symbol) {
        if (!Config.isStock(symbol)) return new String[] {"binance"};
        return symbol.startsWith(Config.CA_STOCK_PREFIX)
                ? new String[] {"eodhd", "alphavantage"}
                : new String[] {"twelvedata"};
    }

    private static JSONObject parse(String json) {
        try {
            return json == null ? null : new JSONObject(json);
        } catch (JSONException e) {
            return null;
        }
    }

    private static Reply expect(int status, Reply reply, State store) throws IOException {
        // token que el servidor ya no conoce: la siguiente ronda registra otro
        if (reply.status == 401) store.save(null);
        if (reply.status != status) throw new IOException("Error " + reply.status);
        return reply;
    }
}
