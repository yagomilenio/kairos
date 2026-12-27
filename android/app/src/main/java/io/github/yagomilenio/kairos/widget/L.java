package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import java.util.Locale;

/** Idioma de los textos nativos: el elegido en Ajustes y, si no hay, el del sistema. */
public final class L {
    private static volatile boolean ready;
    private static volatile String chosen = "";

    private L() {}

    public static void init(Context c) {
        chosen = Store.prefs(c).getString("lang", "");
        ready = true;
    }

    /** Solo para pruebas en la JVM: fija el idioma; null vuelve a «sin inicializar». */
    static void force(String lang) {
        chosen = lang == null ? "" : lang;
        ready = lang != null;
    }

    public static String tr(String es, String en) {
        // sin inicializar (pruebas en la JVM) queda el español
        if (!ready) return es;
        String lang = chosen.isEmpty() ? Locale.getDefault().getLanguage() : chosen;
        return lang.equals("es") ? es : en;
    }
}
