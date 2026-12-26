package io.github.yagomilenio.kairos.widget;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationManagerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONException;
import org.json.JSONObject;

/** La web guarda su estado en el WebView, al que el código nativo no llega: aquí lo recibe. */
@CapacitorPlugin(
        name = "WidgetBridge",
        permissions = @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS}))
public class WidgetBridge extends Plugin {
    @Override
    public void load() {
        openSymbol(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        openSymbol(intent);
    }

    /** Retenido hasta que la web escuche: al arrancar en frío todavía no ha cargado. */
    private void openSymbol(Intent intent) {
        String symbol = intent == null ? null : intent.getStringExtra(Open.SYMBOL);
        // al volver desde recientes Android repite el intent original
        if (symbol == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        intent.removeExtra(Open.SYMBOL);
        notifyListeners("openSymbol", new JSObject().put("symbol", symbol), true);
    }

    @PluginMethod
    public void sync(PluginCall call) {
        String api = call.getString("api", "");
        boolean moved = !api.equals(Store.apiUrl(getContext()));
        Store.prefs(getContext()).edit()
                .putString("appSymbols", call.getString("symbols", ""))
                .putString("apiUrl", api)
                .apply();
        if (moved) for (int id : Widgets.allIds(getContext())) UpdateWorker.now(getContext(), id);
        try {
            call.resolve(new JSObject().put("fired", AlertWorker.sync(getContext(), call.getString("alerts", "[]"))));
        } catch (JSONException e) {
            call.reject("Alertas no válidas", e);
            return;
        }
        Context context = getContext().getApplicationContext();
        new Thread(() -> {
            // sin permiso no se podría avisar; la ronda periódica tampoco hace nada
            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) return;
            try {
                AlertWorker.fireFromServer(context);
            } catch (JSONException ignored) {
                // queda la evaluación local
            }
        }).start();
    }

    @PluginMethod
    public void loadKeys(PluginCall call) {
        Store.twelveKey(getContext()); // mueve la de versiones anteriores
        try {
            call.resolve(JSObject.fromJSONObject(Store.keys(getContext())));
        } catch (JSONException e) {
            call.reject("No se pudieron leer las claves", e);
        }
    }

    @PluginMethod
    public void saveKey(PluginCall call) {
        String name = call.getString("name");
        String value = call.getString("value");
        if (name == null || value == null) {
            call.reject("Falta la clave");
            return;
        }
        try {
            boolean changed = !value.equals(Store.keys(getContext()).optString(name));
            Store.saveKey(getContext(), name, value);
            // los fallos de clave no se reintentan solos hasta la siguiente sesión
            // las rondas de alertas tampoco esperan con la clave anterior
            if (changed) Store.prefs(getContext()).edit().remove("alertStocksAt").remove("alertStocksAnswered")
                    .putInt("alertKeyChanges", Store.prefs(getContext()).getInt("alertKeyChanges", 0) + 1).apply();
            if (changed) for (int id : Widgets.allIds(getContext())) UpdateWorker.now(getContext(), id);
            call.resolve();
        } catch (IOException | JSONException e) {
            call.reject("No se pudo guardar la clave", e);
        }
    }

    @PluginMethod
    public void torontoQuote(PluginCall call) {
        String ticker = call.getString("ticker");
        if (ticker == null) {
            call.reject("Falta el símbolo");
            return;
        }
        // fuera del hilo de los plugins: la red puede tardar y bloquearía las demás llamadas
        new Thread(() -> {
            try {
                long now = System.currentTimeMillis();
                Eodhd.Quote q = Toronto.quote(getContext(), ticker, now);
                call.resolve(new JSObject()
                        .put("time", q.time)
                        .put("open", q.open)
                        .put("high", q.high)
                        .put("low", q.low)
                        .put("close", q.close)
                        .put("previousClose", q.previousClose)
                        .put("stale", Eodhd.stale(q.time, now))
                        .put("pending", q.pending));
            } catch (ApiException e) {
                call.reject(e.getMessage());
            } catch (IOException | JSONException e) {
                // sin el mensaje original, que puede llevar la URL con la clave
                call.reject("No se pudo consultar EODHD");
            }
        }).start();
    }

    /** «Probar» del asistente: solo devuelve el código HTTP, 0 si no hay respuesta. No guarda la clave. */
    @PluginMethod
    public void checkEodhdKey(PluginCall call) {
        String value = call.getString("value");
        if (value == null) {
            call.reject("Falta la clave");
            return;
        }
        new Thread(() -> {
            int status = 0;
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL("https://eodhd.com/api/user?fmt=json&api_token=" + Uri.encode(value))
                        .openConnection();
                c.setConnectTimeout(10_000);
                c.setReadTimeout(15_000);
                status = c.getResponseCode();
            } catch (IOException ignored) {
                // sin red; el mensaje puede llevar la URL con la clave
            } finally {
                if (c != null) c.disconnect();
            }
            call.resolve(new JSObject().put("status", status));
        }).start();
    }

    /** Serie diaria de Alpha Vantage con la misma caché y cupo que el widget y las alertas. */
    @PluginMethod
    public void alphaDaily(PluginCall call) {
        String ticker = call.getString("ticker");
        if (ticker == null) {
            call.reject("Falta el símbolo");
            return;
        }
        new Thread(() -> {
            try {
                JSONObject entry = Alpha.daily(getContext(), ticker, System.currentTimeMillis());
                call.resolve(new JSObject().put("body", entry.getString("body")).put("at", entry.getLong("at")));
            } catch (ApiException e) {
                call.reject(e.getMessage(), e.temporary ? "temporary" : null);
            } catch (IOException e) {
                // sin el mensaje original, que puede llevar la URL con la clave
                call.reject("No se pudo consultar Alpha Vantage", "temporary");
            } catch (JSONException e) {
                call.reject("Respuesta no válida de Alpha Vantage");
            }
        }).start();
    }

    /** Antes de Android 13 las notificaciones no necesitan permiso. */
    @PluginMethod
    public void askNotifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "asked");
        } else {
            call.resolve();
        }
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        call.resolve();
    }
}
