package io.github.yagomilenio.kairos.widget;

/** Formatos de widget y cuántas velas enseña cada uno. */
enum Kind {
    PRICE(Widgets.Price.class, 0, 1),
    SPARK(Widgets.Spark.class, 40, 1),
    PERCENT(Widgets.Percent.class, 0, 1),
    CHART(Widgets.Chart.class, 48, 1),
    LIST(Widgets.Watchlist.class, 30, 20),
    QUAD(Widgets.Quad.class, 26, 4),
    STRIP(Widgets.Strip.class, 0, 4),
    VALUATION(Widgets.Valuations.class, 0, 1);

    final Class<?> provider;
    final int bars;
    final int maxSymbols;

    Kind(Class<?> provider, int bars, int maxSymbols) {
        this.provider = provider;
        this.bars = bars;
        this.maxSymbols = maxSymbols;
    }

    static Kind of(String providerClass) {
        for (Kind k : values()) {
            if (k.provider.getName().equals(providerClass)) return k;
        }
        return null;
    }
}
