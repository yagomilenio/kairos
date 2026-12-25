package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class AlphaTest {
    private static final long NOW = 1_798_113_600_000L; // 24-12 a las 12:00 UTC
    private static final long HOUR = 3_600_000L;
    private static final String BODY = "{\"Time Series (Daily)\":{"
            + "\"2026-12-23\":{\"2. high\":\"23\",\"3. low\":\"21\",\"4. close\":\"22\"},"
            + "\"2026-12-22\":{\"2. high\":\"21\",\"3. low\":\"19\",\"4. close\":\"20\"}}}";

    private final JSONObject state = new JSONObject();
    private int calls;
    private String key = "clave-uno";

    private Alpha.Close get(long now, String body) throws Exception {
        return Alpha.get(state, "FFH", now, key, () -> {
            calls++;
            if (body == null) throw new java.io.IOException();
            return body;
        }, s -> {});
    }

    @Test
    public void leeElUltimoCierreYElAnterior() throws Exception {
        Alpha.Close c = get(NOW, BODY);
        assertEquals(22, c.price, 0);
        assertEquals(20, c.previous, 0);
        assertEquals(23, c.high, 0);
        assertEquals(21, c.low, 0);
        assertEquals(1_797_984_000_000L, c.time);
        assertFalse(c.stale);
    }

    @Test
    public void unCierreRecienDescargadoPeroDeOtraSesionNoEsActual() throws Exception {
        // 24-12 a las 16:00 UTC: la sesión está abierta y el último cierre es del 23
        assertTrue(get(NOW + 4 * HOUR, BODY).stale);
    }

    @Test
    public void laCacheVigenteNoGastaCupo() throws Exception {
        get(NOW, BODY);
        get(NOW + 5 * HOUR, BODY);
        assertEquals(1, calls);
    }

    @Test
    public void siFallaDaElCierreGuardadoComoCaducadoYNoInsiste() throws Exception {
        get(NOW, BODY);
        assertTrue(get(NOW + 7 * HOUR, null).stale);
        assertTrue(get(NOW + 7 * HOUR + 60_000, BODY).stale);
        assertEquals(2, calls);
    }

    @Test
    public void unAvisoDeCupoNoSeGuardaComoDato() {
        assertThrows(ApiException.class, () -> get(NOW, "{\"Information\":\"25 requests per day\"}"));
        assertThrows(ApiException.class, () -> get(NOW + 60_000, BODY));
        assertEquals(1, calls);
    }

    @Test
    public void unaRafagaSoloEsperaCincoMinutos() throws Exception {
        String burst = "{\"Information\":\"Please consider spreading out your requests, 25 requests per day\"}";
        assertTrue(assertThrows(ApiException.class, () -> get(NOW, burst)).temporary);
        assertTrue(assertThrows(ApiException.class, () -> get(NOW + 60_000, BODY)).temporary);
        assertEquals(22, get(NOW + 6 * 60_000, BODY).price, 0);
        assertEquals(2, calls);
    }

    @Test
    public void unCorteDeRedSoloEsperaCincoMinutos() throws Exception {
        assertThrows(java.io.IOException.class, () -> get(NOW, null));
        assertEquals(22, get(NOW + 6 * 60_000, BODY).price, 0);
        assertEquals(2, calls);
    }

    @Test
    public void trasTresFallosPasajerosSeguidosEsperaUnaHora() throws Exception {
        for (int i = 0; i < 3; i++) {
            long at = NOW + i * 6 * 60_000L;
            assertThrows(java.io.IOException.class, () -> get(at, null));
        }
        // el tercero ya no se reintenta a los cinco minutos
        assertTrue(assertThrows(ApiException.class, () -> get(NOW + 18 * 60_000L, BODY)).temporary);
        assertEquals(3, calls);
        assertEquals(22, get(NOW + 12 * 60_000L + HOUR, BODY).price, 0);
    }

    @Test
    public void alCambiarLaClaveSeReintentaEnseguida() throws Exception {
        assertThrows(ApiException.class, () -> get(NOW, "{\"Error Message\":\"Invalid API call\"}"));
        key = "clave-dos";
        assertEquals(22, get(NOW + 60_000, BODY).price, 0);
        assertEquals(2, calls);
    }

    @Test
    public void conLaMismaClaveLaEsperaSeMantiene() {
        assertThrows(ApiException.class, () -> get(NOW, "{\"Error Message\":\"Invalid API call\"}"));
        assertThrows(ApiException.class, () -> get(NOW + 59 * 60_000L, BODY));
        assertEquals(1, calls);
    }

    @Test
    public void laCacheNoGuardaLaClaveEnClaro() throws Exception {
        get(NOW, BODY);
        assertFalse(state.toString().contains(key));
    }

    @Test
    public void elErrorDeClaveOValorSeDistingueTambienDuranteLaEspera() {
        String invalid = "{\"Error Message\":\"Invalid API call clave-uno\"}";
        String expected = "Alpha Vantage no reconoce el valor o la clave";
        assertEquals(expected, assertThrows(ApiException.class, () -> get(NOW, invalid)).getMessage());
        assertEquals(expected, assertThrows(ApiException.class, () -> get(NOW + 60_000, BODY)).getMessage());
    }

    @Test
    public void elCupoAgotadoSeDistingue() {
        ApiException e = assertThrows(ApiException.class, () -> get(NOW, "{\"Information\":\"25 requests per day\"}"));
        assertTrue(e.getMessage().startsWith("Has agotado las consultas de hoy"));
        assertFalse(e.temporary);
    }

    @Test
    public void unExitoReiniciaLaCuentaDeFallos() throws Exception {
        assertThrows(java.io.IOException.class, () -> get(NOW, null));
        assertThrows(java.io.IOException.class, () -> get(NOW + 6 * 60_000L, null));
        get(NOW + 12 * 60_000L, BODY);
        long later = NOW + 7 * HOUR;
        get(later, null);
        get(later + 6 * 60_000L, BODY);
        assertEquals(5, calls);
    }
}
