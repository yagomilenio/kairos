package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.util.AtomicFile;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** La parte de {@link AlertSync} que toca el móvil: fichero del token y red. */
final class AlertSyncDevice {
    private AlertSyncDevice() {}

    /** Con un candado propio: la red no debe bloquear a quien guarda las alertas. */
    static synchronized List<JSONObject> run(Context c) {
        String api = Store.apiUrl(c);
        if (api.isEmpty()) return new ArrayList<>();
        try {
            JSONArray all = new JSONArray(Store.prefs(c).getString("alerts", "[]"));
            JSONObject done = new JSONObject(Store.prefs(c).getString("firedAlerts", "{}"));
            List<JSONObject> active = new ArrayList<>();
            for (int i = 0; i < all.length(); i++) {
                JSONObject alert = all.getJSONObject(i);
                // las de línea no van al servidor: solo admite un nivel fijo
                if (!done.has(alert.getString("id")) && !alert.has("line")) active.add(alert);
            }
            String apiToken = Store.apiToken(c);
            return AlertSync.round(api, active, state(c),
                    (method, url, token, body) -> send(method, url, token, body, apiToken));
        } catch (IOException | JSONException e) {
            // API caída o sin cupo: queda la evaluación local
            return new ArrayList<>();
        }
    }

    private static AlertSync.State state(Context c) {
        AtomicFile file = new AtomicFile(new File(c.getNoBackupFilesDir(), "api-alerts.json"));
        return new AlertSync.State() {
            @Override
            public String load() {
                try {
                    return new String(file.readFully(), StandardCharsets.UTF_8);
                } catch (IOException e) {
                    return null;
                }
            }

            @Override
            public void save(String json) throws IOException {
                if (json == null) {
                    file.delete();
                    return;
                }
                FileOutputStream out = file.startWrite();
                try {
                    out.write(json.getBytes(StandardCharsets.UTF_8));
                    file.finishWrite(out);
                } catch (IOException e) {
                    file.failWrite(out);
                    throw e;
                }
            }
        };
    }

    private static AlertSync.Reply send(String method, String url, String token, String body, String apiToken)
            throws IOException {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10_000);
        c.setReadTimeout(15_000);
        try {
            c.setRequestMethod(method);
            if (!apiToken.isEmpty()) {
                c.setRequestProperty("x-api-token", apiToken);
                c.setInstanceFollowRedirects(false);
            }
            if (token != null) c.setRequestProperty("Authorization", "Bearer " + token);
            if (body != null) {
                c.setDoOutput(true);
                if (!body.isEmpty()) c.setRequestProperty("Content-Type", "application/json");
                try (OutputStream out = c.getOutputStream()) {
                    out.write(body.getBytes(StandardCharsets.UTF_8));
                }
            }
            int status = c.getResponseCode();
            if (status != 200 && status != 201) return new AlertSync.Reply(status, "");
            try (InputStream in = c.getInputStream()) {
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                byte[] buffer = new byte[8192];
                for (int n; (n = in.read(buffer)) != -1; ) out.write(buffer, 0, n);
                return new AlertSync.Reply(status, out.toString("UTF-8"));
            }
        } finally {
            c.disconnect();
        }
    }
}
