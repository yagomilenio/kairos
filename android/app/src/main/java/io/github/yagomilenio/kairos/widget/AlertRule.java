package io.github.yagomilenio.kairos.widget;

/** Cuándo avisa una alerta con la app cerrada: basta con que el precio haya alcanzado el nivel. */
final class AlertRule {
    private AlertRule() {}

    /** «dir» es «above» o «below», como la guarda la web al crear la alerta. */
    static boolean reached(String dir, double level, double price) {
        if (!(level > 0) || !(price > 0) || Double.isInfinite(price)) return false;
        if ("above".equals(dir)) return price >= level;
        return "below".equals(dir) && price <= level;
    }
}
