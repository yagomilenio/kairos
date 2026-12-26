package io.github.yagomilenio.kairos.widget;

import static org.junit.Assert.assertEquals;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import org.junit.Test;

public class SearchTest {
    private static Search.Hit market(String symbol, double volume) {
        return new Search.Hit(symbol, Search.marketName(symbol), 1, 0, volume);
    }

    @Test
    public void torontoStocksAreStocksAndKeepTheirMarket() {
        String symbol = Search.Hit.toronto("FFH", "Fairfax").symbol;
        assertEquals("CA:FFH", symbol);
        assertEquals(true, Config.isStock(symbol));
        assertEquals("FFH.TO", Config.label(symbol));
    }

    @Test
    public void findsByNameAndPrefersQuote() {
        List<Search.Hit> all = Arrays.asList(market("BTCUSDT", 10), market("BTCEUR", 1), market("ETHUSDT", 5));
        assertEquals("BTCEUR", Search.markets(all, "bitcoin", "EUR").get(0).symbol);
        assertEquals("BTCUSDT", Search.markets(all, "btc", "USDT").get(0).symbol);
    }

    @Test
    public void findsStocksByNameAndPutsExactTickerFirst() {
        List<Search.Hit> stocks = Search.stocks("apple", new ArrayList<>(), false);
        assertEquals("US:AAPL", stocks.get(0).symbol);
        List<Search.Hit> merged = Search.merge(Arrays.asList(market("BTCUSDT", 1)), Search.stocks("V", new ArrayList<>(), false), "V");
        assertEquals("US:V", merged.get(0).symbol);
    }

    @Test
    public void distingueFondosYEtf() {
        assertEquals("Fondo", Search.kindOf("Mutual Fund"));
        assertEquals("ETF", Search.kindOf("ETF"));
        assertEquals("Acción", Search.kindOf("Common Stock"));
    }
}
