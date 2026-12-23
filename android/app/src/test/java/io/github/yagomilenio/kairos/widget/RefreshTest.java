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
}
