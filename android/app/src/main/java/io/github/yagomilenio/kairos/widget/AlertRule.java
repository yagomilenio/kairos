package io.github.yagomilenio.kairos.widget;

import java.util.List;
import java.util.Set;

/** Cuándo avisa una alerta con la app cerrada: basta con que el precio haya alcanzado el nivel. */
final class AlertRule {
    private AlertRule() {}

    /**
     * Posición por la que empezar la ronda: la siguiente a la última consultada con éxito. Así el cupo
     * por minuto no deja siempre sin mirar las mismas alertas.
     */
    static int start(List<String> ids, String lastChecked) {
        return ids.isEmpty() ? 0 : (ids.indexOf(lastChecked) + 1) % ids.size();
    }

    /**
     * ¿Hay que repetir la ronda de acciones en el siguiente ciclo? Un fallo permanente no: pediría otra vez las
     * demás y gastaría cupo.
     */
    static boolean retrySoon(Exception e) {
        return !(e instanceof ApiException) || ((ApiException) e).temporary;
    }

    /**
     * ¿Sirve aún la respuesta de una ronda incompleta? Solo con la bolsa cerrada; 6 h es menos que una sesión,
     * así que no puede tapar un cierre nuevo. «at» es 0 si no respondió.
     */
    static boolean answered(long at, long now, boolean open) {
        return !open && at > 0 && now - at < 6 * 3_600_000L;
    }

    /** ¿Están ya disparadas todas? También con la lista vacía. */
    static boolean allFired(List<String> ids, Set<String> fired) {
        return fired.containsAll(ids);
    }

    /** Velas de 1 minuto desde «since», como mucho las que da una petición. */
    static int barsNeeded(long since, long now) {
        return (int) Math.max(1, Math.min(now / 60_000 - since / 60_000 + 1, 1000));
    }

    /** ¿Se tocó el nivel en alguna vela abierta después de crear la alerta? Misma regla que en la web. */
    static boolean touched(String dir, double level, long createdAt, List<Bar> bars) {
        for (Bar bar : bars) {
            if (bar.t >= createdAt && reached(dir, level, "above".equals(dir) ? bar.h : bar.l)) return true;
        }
        return false;
    }

    /** Igual que lineLevel en la web; x0, x1 y x son posiciones en el eje del tiempo. NaN si el trazo no llega. */
    static double lineLevel(String kind, double x0, double p0, double x1, double p1, double x) {
        if ("hline".equals(kind)) return p0;
        if (x1 == x0) return Double.NaN;
        double k = (x - x0) / (x1 - x0);
        if (!"extended".equals(kind) && k < 0) return Double.NaN;
        if (("trend".equals(kind) || "arrow".equals(kind)) && k > 1) return Double.NaN;
        return p0 + k * (p1 - p0);
    }

    /** «dir» es «above» o «below», como la guarda la web al crear la alerta. */
    static boolean reached(String dir, double level, double price) {
        if (!(level > 0) || !(price > 0) || Double.isInfinite(price)) return false;
        if ("above".equals(dir)) return price >= level;
        return "below".equals(dir) && price <= level;
    }
}
