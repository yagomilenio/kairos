package io.github.yagomilenio.kairos.widget;

import android.Manifest;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import org.json.JSONException;

/** La web guarda su estado en el WebView, al que el código nativo no llega: aquí lo recibe. */
@CapacitorPlugin(
        name = "WidgetBridge",
        permissions = @Permission(alias = "notifications", strings = {Manifest.permission.POST_NOTIFICATIONS}))
public class WidgetBridge extends Plugin {
    @PluginMethod
    public void sync(PluginCall call) {
        Store.prefs(getContext()).edit()
                .putString("twelveKey", call.getString("twelveKey", ""))
                .putString("appSymbols", call.getString("symbols", ""))
                .apply();
        try {
            call.resolve(new JSObject().put("fired", AlertWorker.sync(getContext(), call.getString("alerts", "[]"))));
        } catch (JSONException e) {
            call.reject("Alertas no válidas", e);
        }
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
