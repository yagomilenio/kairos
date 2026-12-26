package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class RefreshTest {
    @Test
    public void waitsTheChosenMinutes() {
        assertFalse(Calc.due(2, 0, 60_000));
        assertTrue(Calc.due(2, 0, 119_000));
        assertFalse(Calc.due(20, 0, 15 * 60_000));
        assertTrue(Calc.due(15, 0, 14 * 60_000));
        assertFalse(Calc.due(0, 0, 999_999_999));
    }

    @Test
    public void usesAlarmOnlyWhenNeeded() {
        assertTrue(Calc.needsAlarm(2));
        assertTrue(Calc.needsAlarm(20));
        assertFalse(Calc.needsAlarm(30));
        assertFalse(Calc.needsAlarm(0));
    }

    @Test
    public void soloLosFallosTemporalesQuedanPendientes() throws Exception {
        Asset permanent = new Asset("US:NADA");
        permanent.error = "Símbolo no válido";
        assertTrue(Asset.fromJson(permanent.toJson()).settled());
        Asset temporary = new Asset("US:AAPL");
        temporary.error = "Sin conexión";
        temporary.retry = true;
        assertFalse(Asset.fromJson(temporary.toJson()).settled());
        // instantáneas guardadas por versiones anteriores: con error, se reintenta
        org.json.JSONObject old = permanent.toJson();
        old.remove("retry");
        assertFalse(Asset.fromJson(old).settled());
    }

    @Test
    public void repiteSoloElValorSinCierre() throws Exception {
        // sábado 19-12-2026, bolsa cerrada
        long closed = java.time.Instant.parse("2026-12-19T17:00:00Z").toEpochMilli();
        Asset a = new Asset("CA:FFH");
        a.pending = true;
        assertTrue(Calc.priceDue(false, Asset.fromJson(a.toJson()).pending, 30, a.symbol, closed));
        assertFalse(Calc.priceDue(false, false, 30, "US:AAPL", closed));
    }

    @Test
    public void sparesQuotaWhileTheMarketIsClosed() {
        long hour = 3_600_000L;
        // jueves 17-12-2026, 12:00 en Nueva York
        long open = java.time.Instant.parse("2026-12-17T17:00:00Z").toEpochMilli();
        assertTrue(Calc.stocksDue(true, open - hour, open, java.util.Collections.singletonList("US:AAPL")));
        assertFalse(Calc.stocksDue(true, open - 60_000, open, java.util.Collections.singletonList("US:AAPL")));
        // primera consulta tras el cierre: recoge el último precio
        assertTrue(Calc.stocksDue(true, open, open + 6 * hour, java.util.Collections.singletonList("US:AAPL")));
        long night = open + 8 * hour;
        assertFalse(Calc.stocksDue(true, night, night + hour, java.util.Collections.singletonList("US:AAPL")));
        assertTrue(Calc.stocksDue(false, night, night + hour, java.util.Collections.singletonList("US:AAPL")));
        assertTrue(Calc.stocksDue(true, night, night + 6 * hour, java.util.Collections.singletonList("US:AAPL")));
    }
}
