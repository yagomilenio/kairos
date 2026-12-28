package io.github.yagomilenio.kairos;

import android.app.Application;
import io.github.yagomilenio.kairos.widget.L;

public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        L.init(this);
    }
}
