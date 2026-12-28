package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import org.junit.Test;

public class ValuationTest {
    private static List<Valuation.Quarter> quarters(double... eps) {
        List<Valuation.Quarter> out = new ArrayList<>();
        for (int i = 0; i < eps.length; i++) {
            out.add(new Valuation.Quarter(String.format("20%02d-%02d-15", 20 + i / 4, 1 + i % 4 * 3), eps[i]));
        }
        return out;
    }

    private static Valuation.Point at(String date, double close, List<Valuation.Quarter> q, Valuation.Split... splits) {
        return Valuation.series(Collections.singletonList(date), Collections.singletonList(close), q, Arrays.asList(splits)).get(0);
    }

    @Test
    public void perYPegConElBeneficioDeDoceMeses() {
        Valuation.Point p = at("2022-01-31", 100, quarters(1, 1, 1, 1, 1.25, 1.25, 1.25, 1.25));
        assertEquals(20, p.pe, 1e-9);
        assertEquals(0.8, p.peg, 1e-9);
    }

    @Test
    public void elPrecioSeAjustaPorLosDesdoblamientosPosteriores() {
        Valuation.Point p = at("2021-01-31", 100, quarters(1, 1, 1, 1), new Valuation.Split("2021-06-01", 2));
        assertEquals(12.5, p.pe, 1e-9);
    }

    @Test
    public void sinCuatroTrimestresPublicadosNoHayPunto() {
        assertTrue(Valuation.series(Collections.singletonList("2020-09-30"), Collections.singletonList(100d),
                quarters(1, 1, 1, 1), Collections.emptyList()).isEmpty());
    }

    @Test
    public void conPerdidasOSinCrecimientoNoSeInventaElDato() {
        assertTrue(Double.isNaN(at("2021-01-31", 100, quarters(-1, -1, -1, -1)).pe));
        assertTrue(Double.isNaN(at("2022-01-31", 100, quarters(1, 1, 1, 1, 1, 1, 1, 1)).peg));
    }
}
