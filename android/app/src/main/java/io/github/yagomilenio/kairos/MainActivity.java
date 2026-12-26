package io.github.yagomilenio.kairos;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import io.github.yagomilenio.kairos.widget.WidgetBridge;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(WidgetBridge.class);
        registerPlugin(Updater.class);
        super.onCreate(state);
    }
}
