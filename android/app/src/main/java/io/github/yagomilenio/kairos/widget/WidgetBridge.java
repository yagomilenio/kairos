package io.github.yagomilenio.kairos.widget;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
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
        String lang = call.getString("lang", "");
        boolean moved = !api.equals(Store.apiUrl(getContext()))
                || !lang.equals(Store.prefs(getContext()).getString("lang", ""));
        Store.prefs(getContext()).edit()
                .putString("appSymbols", call.getString("symbols", ""))
                .putString("apiUrl", api)
                .putString("lang", lang)
                .apply();
        L.init(getContext());
        if (moved) for (int id : Widgets.allIds(getContext())) UpdateWorker.now(getContext(), id);
        String drawings = call.getString("drawings", "{}");
        if (!drawings.equals(Store.prefs(getContext()).getString("drawings", "{}"))) {
            Store.prefs(getContext()).edit().putString("drawings", drawings).apply();
            // solo repinta: no gasta consultas
            for (int id : Widgets.allIds(getContext())) Widgets.render(getContext(), id);
        }
        try {
            call.resolve(new JSObject().put("fired", AlertWorker.sync(getContext(), call.getString("alerts", "[]"))));
        } catch (JSONException e) {
            call.reject(L.tr("Alertas no válidas", "Invalid alerts"), e);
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

    /** Recibe lo gastado hoy por la app y devuelve lo reservado para widgets y alertas. */
    @PluginMethod
    public void reserve(PluginCall call) {
        Reserve.saveAppUsed(getContext(), call.getInt("used", 0));
        call.resolve(new JSObject().put("calls", Reserve.total(getContext())));
    }

    @PluginMethod
    public void fitsAlert(PluginCall call) {
        String symbol = call.getString("symbol");
        if (symbol == null) {
            call.reject(L.tr("Falta el símbolo", "Missing symbol"));
            return;
        }
        Reserve.saveAppUsed(getContext(), call.getInt("used", 0));
        call.resolve(new JSObject().put("fits", Reserve.fitsAlert(getContext(), symbol)));
    }

    @PluginMethod
    public void loadKeys(PluginCall call) {
        Store.twelveKey(getContext()); // mueve la de versiones anteriores
        try {
            call.resolve(JSObject.fromJSONObject(Store.keys(getContext())));
        } catch (JSONException e) {
            call.reject(L.tr("No se pudieron leer las claves", "Could not read the keys"), e);
        }
    }

    @PluginMethod
    public void saveKey(PluginCall call) {
        String name = call.getString("name");
        String value = call.getString("value");
        if (name == null || value == null) {
            call.reject(L.tr("Falta la clave", "Missing key"));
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
            call.reject(L.tr("No se pudo guardar la clave", "Could not save the key"), e);
        }
    }

    @PluginMethod
    public void torontoQuote(PluginCall call) {
        String ticker = call.getString("ticker");
        if (ticker == null) {
            call.reject(L.tr("Falta el símbolo", "Missing symbol"));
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
                call.reject(L.tr("No se pudo consultar EODHD", "Could not query EODHD"));
            }
        }).start();
    }

    /** Serie diaria de Alpha Vantage con la misma caché y cupo que el widget y las alertas. */
    @PluginMethod
    public void alphaDaily(PluginCall call) {
        String ticker = call.getString("ticker");
        if (ticker == null) {
            call.reject(L.tr("Falta el símbolo", "Missing symbol"));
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
                call.reject(L.tr("No se pudo consultar Alpha Vantage", "Could not query Alpha Vantage"), "temporary");
            } catch (JSONException e) {
                call.reject(L.tr("Respuesta no válida de Alpha Vantage", "Invalid response from Alpha Vantage"));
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
