package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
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
    public void laRondaSigueDondeSeQuedo() {
        List<String> ids = Arrays.asList("a", "b", "c");
        assertEquals(0, AlertRule.start(ids, ""));
        assertEquals(2, AlertRule.start(ids, "b"));
        assertEquals(0, AlertRule.start(ids, "c"));
        assertEquals(0, AlertRule.start(ids, "borrada"));
        assertEquals(0, AlertRule.start(Collections.<String>emptyList(), "a"));
    }

    @Test
    public void noAvisaConDatosNoValidos() {
        assertFalse(AlertRule.reached("below", 100, 0));
        assertFalse(AlertRule.reached("below", 100, Double.NaN));
        assertFalse(AlertRule.reached("above", 100, Double.POSITIVE_INFINITY));
        assertFalse(AlertRule.reached("otra", 100, 100));
    }
}
