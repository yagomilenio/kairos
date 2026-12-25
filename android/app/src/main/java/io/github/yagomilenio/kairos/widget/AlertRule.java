package io.github.yagomilenio.kairos.widget;

import java.util.List;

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

    /** «dir» es «above» o «below», como la guarda la web al crear la alerta. */
    static boolean reached(String dir, double level, double price) {
        if (!(level > 0) || !(price > 0) || Double.isInfinite(price)) return false;
        if ("above".equals(dir)) return price >= level;
        return "below".equals(dir) && price <= level;
    }
}
