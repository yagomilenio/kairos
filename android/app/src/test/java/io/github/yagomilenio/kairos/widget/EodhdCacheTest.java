package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.assertThrows;

import java.io.IOException;
import java.time.Instant;
import org.json.JSONObject;
import org.junit.Test;

public class EodhdCacheTest {
    private static final String BODY = "{\"timestamp\":1798039800,\"open\":1,\"high\":3,\"low\":1,\"close\":2,\"previousClose\":1}";

    private static long at(String iso) {
        return Instant.parse(iso).toEpochMilli();
    }

    private static final Eodhd.Source OFFLINE = () -> {
        throw new IOException();
    };

    @Test
    public void sirveLaGuardadaSiNoTocaOFalla() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.get(state, "FFH", at("2026-12-23T15:00:00Z"), () -> BODY, s -> {});
        // a los 10 minutos no toca consultar
        assertEquals(2, Eodhd.get(state, "FFH", at("2026-12-23T15:10:00Z"), OFFLINE, s -> {}).close, 0);
        // a la hora sí, pero no hay red
        assertEquals(2, Eodhd.get(state, "FFH", at("2026-12-23T16:00:00Z"), OFFLINE, s -> {}).close, 0);
        assertEquals(2, state.getInt("used"));
    }

    @Test
    public void unDatoViejoNoPasaPorActual() {
        // cierre del viernes 18: vale el fin de semana, no el lunes tras cerrar
        long friday = at("2026-12-18T21:00:00Z");
        assertFalse(Eodhd.stale(friday, at("2026-12-20T15:00:00Z")));
        assertTrue(Eodhd.stale(friday, at("2026-12-21T22:00:00Z")));
    }

    @Test
    public void unFestivoNoEnvejeceElDato() {
        // Nochebuena a las 13:00 de Toronto; el 25 y el 28 la bolsa cierra
        long eve = at("2026-12-24T18:00:00Z");
        assertFalse(Eodhd.stale(eve, at("2026-12-25T22:00:00Z")));
        assertFalse(Eodhd.stale(eve, at("2026-12-28T22:00:00Z")));
        assertTrue(Eodhd.stale(eve, at("2026-12-29T22:00:00Z")));
    }

    @Test
    public void enFestivoNoGastaCupoSiYaTieneElCierre() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.get(state, "FFH", at("2026-12-24T22:00:00Z"), () -> BODY, s -> {});
        assertFalse(Eodhd.reserve(state, "FFH", at("2026-12-25T15:00:00Z")));
    }

    @Test
    public void sinGuardadaElFalloSeVe() {
        assertThrows(IOException.class,
                () -> Eodhd.get(new JSONObject(), "FFH", at("2026-12-23T15:00:00Z"), OFFLINE, s -> {}));
    }

    @Test
    public void enSesionElDatoDeAyerEsAntiguo() {
        long monday = at("2026-12-21T15:00:00Z");
        assertTrue(Eodhd.stale(monday, at("2026-12-22T15:00:00Z")));
        // recién abierta, con 20 min de retraso aún no puede haber dato de hoy
        assertFalse(Eodhd.stale(at("2026-12-21T21:00:00Z"), at("2026-12-22T14:35:00Z")));
    }

    @Test
    public void unRechazoSigueSiendoPermanenteDuranteLaEspera() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.Source rejected = () -> {
            throw new ApiException("Error 401", 401);
        };
        assertThrows(ApiException.class,
                () -> Eodhd.get(state, "FFH", at("2026-12-23T15:00:00Z"), rejected, s -> {}));
        ApiException e = assertThrows(ApiException.class,
                () -> Eodhd.get(state, "FFH", at("2026-12-23T15:10:00Z"), OFFLINE, s -> {}));
        assertEquals("Error 401", e.getMessage());
        assertFalse(e.temporary);
    }

    @Test
    public void otraClaveConsultaSinEsperar() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.useKey(state, "mala");
        assertThrows(IOException.class,
                () -> Eodhd.get(state, "FFH", at("2026-12-23T15:00:00Z"), OFFLINE, s -> {}));
        Eodhd.useKey(state, "buena");
        assertEquals(2, Eodhd.get(state, "FFH", at("2026-12-23T15:01:00Z"), () -> BODY, s -> {}).close, 0);
        assertEquals(2, state.getInt("used"));
    }

    @Test
    public void laCacheSinElCierreQuedaPendiente() throws Exception {
        JSONObject state = new JSONObject();
        // 15:00 de Toronto, con la sesión abierta
        Eodhd.get(state, "FFH", at("2026-12-23T20:00:00Z"), () -> BODY, s -> {});
        assertFalse(Eodhd.get(state, "FFH", at("2026-12-23T20:10:00Z"), OFFLINE, s -> {}).pending);
        // 16:25, falla la consulta del cierre y también durante la espera
        assertTrue(Eodhd.get(state, "FFH", at("2026-12-23T21:25:00Z"), OFFLINE, s -> {}).pending);
        assertTrue(Eodhd.get(state, "FFH", at("2026-12-23T21:40:00Z"), OFFLINE, s -> {}).pending);
        // pasada la espera sale bien
        assertFalse(Eodhd.get(state, "FFH", at("2026-12-23T23:30:00Z"), () -> BODY, s -> {}).pending);
        assertFalse(Eodhd.get(state, "FFH", at("2026-12-23T23:40:00Z"), OFFLINE, s -> {}).pending);
    }

    @Test
    public void trasUnRechazoNoSeEsperaElCierre() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.get(state, "FFH", at("2026-12-23T20:00:00Z"), () -> BODY, s -> {});
        Eodhd.Source rejected = () -> {
            throw new ApiException("Clave no válida");
        };
        assertFalse(Eodhd.get(state, "FFH", at("2026-12-23T21:25:00Z"), rejected, s -> {}).pending);
    }

    @Test
    public void losReintentosNocturnosDejanCupoParaLaSesion() throws Exception {
        JSONObject state = new JSONObject();
        String[] tickers = {"FFH", "RY", "TD"};
        for (String t : tickers) Eodhd.get(state, t, at("2026-12-22T15:00:00Z"), () -> BODY, s -> {});
        // toda la noche fallando, con el contador ya reiniciado a medianoche UTC
        for (long now = at("2026-12-23T00:00:00Z"); now < at("2026-12-23T14:30:00Z"); now += 15 * 60_000L) {
            for (String t : tickers) Eodhd.get(state, t, now, OFFLINE, s -> {});
        }
        assertEquals(Eodhd.DAILY_CALLS / 2, state.getInt("used"));
    }

    @Test
    public void trasUn403NoGastaMasCupoHastaCambiarDeClave() throws Exception {
        JSONObject state = new JSONObject();
        Eodhd.useKey(state, "sin plan");
        Eodhd.Source forbidden = () -> {
            throw Eodhd.error(403);
        };
        assertThrows(ApiException.class,
                () -> Eodhd.get(state, "FFH", at("2026-12-23T15:00:00Z"), forbidden, s -> {}));
        // horas y días después sigue el mismo mensaje, sin consultar
        ApiException e = assertThrows(ApiException.class,
                () -> Eodhd.get(state, "FFH", at("2026-12-29T15:00:00Z"), () -> BODY, s -> {}));
        assertEquals("EODHD 403: revisa plan", e.getMessage());
        assertEquals(0, state.getInt("used"));
        // a la semana prueba una vez más, por si el plan ha cambiado
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-30T15:00:00Z")));
        Eodhd.useKey(state, "con plan");
        assertEquals(2, Eodhd.get(state, "FFH", at("2026-12-29T15:01:00Z"), () -> BODY, s -> {}).close, 0);
    }
}
