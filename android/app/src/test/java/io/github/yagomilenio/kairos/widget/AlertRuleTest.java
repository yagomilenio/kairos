package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class AlertRuleTest {
    @Test
    public void avisaAlAlcanzarElNivel() {
        assertTrue(AlertRule.reached("above", 100, 100));
        assertTrue(AlertRule.reached("above", 100, 101));
        assertTrue(AlertRule.reached("below", 100, 99));
        assertFalse(AlertRule.reached("above", 100, 99));
        assertFalse(AlertRule.reached("below", 100, 101));
    }

    @Test
    public void noAvisaConDatosNoValidos() {
        assertFalse(AlertRule.reached("below", 100, 0));
        assertFalse(AlertRule.reached("below", 100, Double.NaN));
        assertFalse(AlertRule.reached("above", 100, Double.POSITIVE_INFINITY));
        assertFalse(AlertRule.reached("otra", 100, 100));
    }
}
