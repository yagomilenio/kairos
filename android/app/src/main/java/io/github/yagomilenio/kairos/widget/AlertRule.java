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

    /** ¿Están ya disparadas todas? También con la lista vacía. */
    static boolean allFired(List<String> ids, Set<String> fired) {
        return fired.containsAll(ids);
    }

    /** «dir» es «above» o «below», como la guarda la web al crear la alerta. */
    static boolean reached(String dir, double level, double price) {
        if (!(level > 0) || !(price > 0) || Double.isInfinite(price)) return false;
        if ("above".equals(dir)) return price >= level;
        return "below".equals(dir) && price <= level;
    }
}
