package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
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
    public void sabeCuandoNoQuedaNingunaPendiente() {
        Set<String> fired = new HashSet<>(Arrays.asList("a", "b"));
        assertTrue(AlertRule.allFired(Arrays.asList("a", "b"), fired));
        assertTrue(AlertRule.allFired(Collections.<String>emptyList(), fired));
        assertFalse(AlertRule.allFired(Arrays.asList("a", "c"), fired));
    }

    @Test
    public void noAvisaConDatosNoValidos() {
        assertFalse(AlertRule.reached("below", 100, 0));
        assertFalse(AlertRule.reached("below", 100, Double.NaN));
        assertFalse(AlertRule.reached("above", 100, Double.POSITIVE_INFINITY));
        assertFalse(AlertRule.reached("otra", 100, 100));
    }

    @Test
    public void soloRedCupoYServidorRepitenLaRonda() {
        org.junit.Assert.assertTrue(AlertRule.retrySoon(new java.io.IOException()));
        org.junit.Assert.assertTrue(AlertRule.retrySoon(Api.httpError(429)));
        org.junit.Assert.assertTrue(AlertRule.retrySoon(Api.httpError(503)));
        for (int status : new int[] {400, 401, 403, 404}) {
            org.junit.Assert.assertFalse(AlertRule.retrySoon(Api.httpError(status)));
        }
        org.junit.Assert.assertFalse(AlertRule.retrySoon(new ApiException("Dato antiguo")));
    }
}
