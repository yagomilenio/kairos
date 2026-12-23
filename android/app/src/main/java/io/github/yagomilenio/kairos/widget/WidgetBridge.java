package io.github.yagomilenio.kairos.widget;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** La web guarda su estado en el WebView, al que los widgets no llegan: aquí lo reciben. */
@CapacitorPlugin(name = "WidgetBridge")
public class WidgetBridge extends Plugin {
    @PluginMethod
    public void sync(PluginCall call) {
        Store.prefs(getContext()).edit()
                .putString("twelveKey", call.getString("twelveKey", ""))
                .putString("appSymbols", call.getString("symbols", ""))
                .apply();
        call.resolve();
    }
}
