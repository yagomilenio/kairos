package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import android.net.Uri;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import org.json.JSONException;
import org.json.JSONObject;

/** Cotización de Toronto para la app y el widget: comparten caché y cupo. */
final class Toronto {
    static final String KEY_NAME = "kairos:eodhd:key";

    private Toronto() {}

    static boolean configured(Context c) {
        return !Store.apiUrl(c).isEmpty();
    }

    // synchronized durante la descarga: dos llamadas a la vez gastarían dos consultas
    static synchronized Eodhd.Quote quote(Context c, String ticker, long now)
            throws IOException, JSONException, ApiException {
        String base = Store.apiUrl(c);
        if (base.isEmpty()) throw new ApiException(L.tr("Falta el servidor", "Missing server"));
        String token = Store.apiToken(c);
        String own = Store.keys(c).optString(KEY_NAME);
        // al cambiar de servidor, token o clave, los fallos guardados dejan de contar
        String key = base + " " + token + " " + own;
        AtomicFile file = new AtomicFile(new File(c.getFilesDir(), "eodhd.json"));
        JSONObject state;
        try {
            state = new JSONObject(new String(file.readFully(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) {
            state = new JSONObject();
        }
        Eodhd.useKey(state, key);
        // EODHD escribe con guion las clases de acciones: RCI.B es RCI-B.TO
        String url = Api.relay(base, "eodhd") + "/real-time/" + Uri.encode(ticker.replace('.', '-')) + ".TO?fmt=json"
                + (own.isEmpty() ? "" : "&api_token=" + Uri.encode(own));
        Eodhd.Source source = () -> {
            try {
                return Api.download(url, token);
            } catch (ApiException e) {
                throw Eodhd.error(e.code);
            }
        };
        return Eodhd.get(state, ticker, now, source, s -> {
            FileOutputStream out = file.startWrite();
            try {
                out.write(s.toString().getBytes(StandardCharsets.UTF_8));
                file.finishWrite(out);
            } catch (IOException e) {
                file.failWrite(out);
                throw e;
            }
        });
    }
}
