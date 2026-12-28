package io.github.yagomilenio.kairos.widget;

/** Una vela; t es la apertura en milisegundos UTC. */
final class Bar {
    final long t;
    final double o, h, l, c, v;

    Bar(long t, double o, double h, double l, double c, double v) {
        this.t = t;
        this.o = o;
        this.h = h;
        this.l = l;
        this.c = c;
        this.v = v;
    }
}
