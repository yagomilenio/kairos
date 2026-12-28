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
    public void elNivelDeUnaLineaSigueLaPendiente() {
        assertEquals(150, AlertRule.lineLevel("trend", 0, 100, 10, 200, 5), 1e-9);
        assertEquals(300, AlertRule.lineLevel("ray", 0, 100, 10, 200, 20), 1e-9);
        assertTrue(Double.isNaN(AlertRule.lineLevel("trend", 0, 100, 10, 200, 20)));
        assertFalse(AlertRule.reached("below", Double.NaN, 1));
    }

    @Test
    public void avisaAlAlcanzarElNivel() {
        assertTrue(AlertRule.reached("above", 100, 100));
        assertTrue(AlertRule.reached("above", 100, 101));
        assertTrue(AlertRule.reached("below", 100, 99));
        assertFalse(AlertRule.reached("above", 100, 99));
        assertFalse(AlertRule.reached("below", 100, 101));
    }

    @Test
    public void veElToqueEntreDosComprobaciones() {
        List<Bar> bars = Arrays.asList(new Bar(60_000, 100, 111, 89, 100, 1));
        assertTrue(AlertRule.touched("above", 110, 60_000, bars));
        assertTrue(AlertRule.touched("below", 90, 60_000, bars));
        assertFalse(AlertRule.touched("above", 112, 60_000, bars));
        // la vela abrió antes de crear la alerta
        assertFalse(AlertRule.touched("above", 110, 60_001, bars));
    }

    @Test
    public void pideLasVelasQueFaltanConTope() {
        assertEquals(6, AlertRule.barsNeeded(60_000, 360_000));
        assertEquals(1, AlertRule.barsNeeded(360_000, 60_000));
        assertEquals(1000, AlertRule.barsNeeded(0, 999_999_999));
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
    public void relanzarNoCambiaSiSeRepiteLaRonda() {
        for (Exception original : new Exception[] {
                new java.io.IOException(), Api.httpError(429), Api.httpError(503), Api.httpError(404),
                new org.json.JSONException("roto")}) {
            Exception relanzada = org.junit.Assert.assertThrows(Exception.class, () -> Api.rethrow(original));
            org.junit.Assert.assertEquals(AlertRule.retrySoon(original), AlertRule.retrySoon(relanzada));
        }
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

    @Test
    public void conBolsaCerradaNoRepiteLasYaRespondidas() {
        long now = 100 * 3_600_000L;
        assertTrue(AlertRule.answered(now - 900_000L, now, false));
        assertFalse(AlertRule.answered(now - 900_000L, now, true));
        assertFalse(AlertRule.answered(now - 6 * 3_600_000L, now, false));
        assertFalse(AlertRule.answered(0, now, false));
    }

    @Test
    public void elRespaldoSoloSeReintentaSiElFalloEsTemporal() {
        Asset a = new Asset("CA:SHOP");
        Api.markBackup(a, Api.httpError(503), "24/12");
        assertTrue(a.retry);
        assertEquals("Cierre 24/12", a.error);
        ApiException permanente = Api.httpError(401);
        Api.markBackup(a, permanente, "24/12");
        assertFalse(a.retry);
        assertEquals(permanente.getMessage() + " · Cierre 24/12", a.error);
        Api.markBackup(a, null, "24/12");
        assertTrue(a.retry);
    }
}
