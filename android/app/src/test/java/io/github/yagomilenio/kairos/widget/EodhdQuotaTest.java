package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import java.time.Instant;
import org.json.JSONException;
import org.json.JSONObject;
import org.junit.Test;

public class EodhdQuotaTest {
    private static long at(String iso) {
        return Instant.parse(iso).toEpochMilli();
    }

    @Test
    public void esperaEntreConsultasConLaBolsaAbierta() throws JSONException {
        JSONObject state = new JSONObject();
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-23T15:00:00Z")));
        assertFalse(Eodhd.reserve(state, "FFH", at("2026-12-23T15:10:00Z")));
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-23T15:31:00Z")));
        assertEquals(2, state.getInt("used"));
    }

    @Test
    public void noRepiteConLaBolsaCerrada() throws JSONException {
        JSONObject state = new JSONObject();
        // sábado: una consulta para tener el cierre del viernes y ninguna más
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-19T15:00:00Z")));
        Eodhd.done(state, "FFH", at("2026-12-19T15:00:00Z"));
        assertFalse(Eodhd.reserve(state, "FFH", at("2026-12-20T15:00:00Z")));
    }

    @Test
    public void reintentaElCierreSiLaConsultaFalla() throws JSONException {
        JSONObject state = new JSONObject();
        // miércoles 16:30 en Toronto, sin llamar a done: la consulta ha fallado
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-23T21:30:00Z")));
        assertFalse(Eodhd.reserve(state, "FFH", at("2026-12-23T22:00:00Z")));
        assertTrue(Eodhd.reserve(state, "FFH", at("2026-12-23T23:31:00Z")));
        Eodhd.done(state, "FFH", at("2026-12-23T23:31:00Z"));
        assertFalse(Eodhd.reserve(state, "FFH", at("2026-12-24T03:00:00Z")));
    }

    @Test
    public void respetaElCupoDiario() throws JSONException {
        JSONObject state = new JSONObject();
        long now = at("2026-12-23T15:00:00Z");
        for (int i = 0; i < Eodhd.DAILY_CALLS; i++) assertTrue(Eodhd.reserve(state, "S" + i, now));
        assertFalse(Eodhd.reserve(state, "OTRO", now));
        assertTrue(Eodhd.reserve(state, "OTRO", at("2026-12-24T15:00:00Z")));
    }
}
