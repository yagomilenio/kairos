package io.github.yagomilenio.kairos.widget;

import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import io.github.yagomilenio.kairos.MainActivity;

/** Abre la app, en la gráfica de un símbolo si se indica. */
final class Open {
    static final String SYMBOL = "symbol";

    private Open() {}

    static PendingIntent app(Context c, String symbol) {
        Intent intent = new Intent(c, MainActivity.class);
        if (symbol != null) {
            // la URI distingue los PendingIntent: los extras no cuentan y se pisarían entre sí
            intent.setData(Uri.fromParts("kairos", symbol, null)).putExtra(SYMBOL, symbol);
        }
        return PendingIntent.getActivity(c, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
