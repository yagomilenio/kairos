package io.github.yagomilenio.kairos.widget;

import java.util.ArrayList;
import java.util.List;

/**
 * PER y PEG históricos a partir de precios, beneficios trimestrales y desdoblamientos.
 * Las fechas son «yyyy-MM-dd», que se ordenan como texto.
 */
final class Valuation {
    static final class Quarter {
        final String reported;
        final double eps;

        Quarter(String reported, double eps) {
            this.reported = reported;
            this.eps = eps;
        }
    }

    static final class Split {
        final String date;
        final double factor;

        Split(String date, double factor) {
            this.date = date;
            this.factor = factor;
        }
    }

    static final class Point {
        final String date;
        /** NaN cuando no tiene sentido: pérdidas o, en el PEG, beneficio que no crece. */
        final double pe, peg;

        Point(String date, double pe, double peg) {
            this.date = date;
            this.pe = pe;
            this.peg = peg;
        }
    }

    private Valuation() {}

    /**
     * Un punto por precio desde que hay cuatro trimestres publicados. Los trimestres van del más antiguo al más
     * reciente y con el beneficio ya ajustado por desdoblamientos; los precios, sin ajustar.
     */
    static List<Point> series(List<String> dates, List<Double> closes, List<Quarter> quarters, List<Split> splits) {
        List<Point> out = new ArrayList<>();
        int known = 0;
        for (int i = 0; i < dates.size(); i++) {
            String date = dates.get(i);
            // solo lo ya publicado en esa fecha
            while (known < quarters.size() && quarters.get(known).reported.compareTo(date) <= 0) known++;
            if (known < 4) continue;
            double price = closes.get(i);
            for (Split s : splits) {
                if (s.date.compareTo(date) > 0) price /= s.factor;
            }
            double eps = year(quarters, known);
            double pe = eps > 0 ? price / eps : Double.NaN;
            double peg = Double.NaN;
            if (known >= 8) {
                double before = year(quarters, known - 4);
                if (before > 0 && eps > before) peg = pe / ((eps / before - 1) * 100);
            }
            out.add(new Point(date, pe, peg));
        }
        return out;
    }

    private static double year(List<Quarter> quarters, int end) {
        double sum = 0;
        for (int i = end - 4; i < end; i++) sum += quarters.get(i).eps;
        return sum;
    }
}
