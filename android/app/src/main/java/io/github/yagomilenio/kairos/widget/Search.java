package io.github.yagomilenio.kairos.widget;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/** La lógica del buscador de la app (search.ts y results.ts). */
final class Search {
    static final class Hit {
        final String symbol, name;
        /** «Acción», «ETF» o «Fondo»; solo se enseña en los resultados sin precio. */
        String kind = L.tr("Acción", "Stock");
        final double price, change, volume;

        Hit(String symbol, String name, double price, double change, double volume) {
            this.symbol = symbol;
            this.name = name;
            this.price = price;
            this.change = change;
            this.volume = volume;
        }

        static Hit toronto(String ticker, String name) {
            return new Hit(Config.CA_STOCK_PREFIX + ticker, name, Double.NaN, Double.NaN, 0);
        }

        static Hit listed(String symbol, String name) {
            return new Hit(symbol, name, Double.NaN, Double.NaN, 0);
        }

        static Hit stock(String ticker, String name) {
            return new Hit(Config.STOCK_PREFIX + ticker, name, Double.NaN, Double.NaN, 0);
        }
    }

    /** El «instrument_type» de Twelve Data. */
    static String kindOf(String type) {
        if (type.equals("ETF")) return "ETF";
        return type.equals("Mutual Fund") ? L.tr("Fondo", "Fund") : L.tr("Acción", "Stock");
    }

    private static final List<String> QUOTES =
            Arrays.asList("USDT", "USDC", "EUR", "BTC", "FDUSD", "ETH", "BNB", "TRY", "BRL", "JPY");

    private static final String[] NAMES = ("ADA=Cardano,ATOM=Cosmos,AVAX=Avalanche,BCH=Bitcoin Cash,BNB=BNB,BTC=Bitcoin,"
            + "DOGE=Dogecoin,DOT=Polkadot,ETH=Ethereum,LINK=Chainlink,LTC=Litecoin,NEAR=Near Protocol,PEPE=Pepe,"
            + "SHIB=Shiba Inu,SOL=Solana,SUI=Sui,TON=Toncoin,TRX=Tron,UNI=Uniswap,XLM=Stellar,XRP=Ripple").split(",");

    private static final String[] STOCKS = ("AAPL=Apple,MSFT=Microsoft,NVDA=NVIDIA,GOOGL=Alphabet (Google),AMZN=Amazon,"
            + "META=Meta Platforms,TSLA=Tesla,AMD=Advanced Micro Devices,PLTR=Palantir,NFLX=Netflix,INTC=Intel,"
            + "JPM=JPMorgan Chase,V=Visa,KO=Coca-Cola,DIS=Walt Disney,SPY=SPDR S&P 500 ETF,"
            + "QQQ=Invesco QQQ (Nasdaq 100)").split(",");

    private Search() {}

    static String quoteOf(String symbol) {
        for (String q : QUOTES) {
            if (symbol.length() > q.length() && symbol.endsWith(q)) return q;
        }
        return null;
    }

    static String marketName(String symbol) {
        String quote = quoteOf(symbol);
        if (quote == null) return "";
        String base = symbol.substring(0, symbol.length() - quote.length());
        for (String n : NAMES) {
            if (n.startsWith(base + "=")) return n.substring(base.length() + 1);
        }
        return "";
    }

    /** 0 es la mejor coincidencia; -1, ninguna. */
    private static int score(Hit m, String q) {
        String base = m.symbol.substring(0, m.symbol.length() - quoteOf(m.symbol).length());
        String name = m.name.toUpperCase(Locale.ROOT).replace(" ", "");
        if (m.symbol.equals(q)) return 0;
        if (base.equals(q)) return 1;
        if (base.startsWith(q)) return 2;
        if (name.startsWith(q)) return 3;
        if (m.symbol.startsWith(q)) return 4;
        return m.symbol.contains(q) || name.contains(q) ? 5 : -1;
    }

    static List<Hit> markets(List<Hit> all, String query, String preferred) {
        String q = query.toUpperCase(Locale.ROOT).replaceAll("[\\s/_-]", "");
        List<Hit> hits = new ArrayList<>();
        for (Hit m : all) {
            if (q.isEmpty() ? preferred.equals(quoteOf(m.symbol)) : score(m, q) >= 0) hits.add(m);
        }
        Collections.sort(hits, (a, b) -> {
            int by = q.isEmpty() ? 0 : Integer.compare(score(a, q), score(b, q));
            if (by == 0) by = Integer.compare(rank(a, preferred), rank(b, preferred));
            return by != 0 ? by : Double.compare(b.volume, a.volume);
        });
        return hits.subList(0, Math.min(hits.size(), q.isEmpty() ? 5 : 8));
    }

    private static int rank(Hit m, String preferred) {
        String quote = quoteOf(m.symbol);
        return preferred.equals(quote) ? -1 : QUOTES.indexOf(quote);
    }

    private static String compact(String s) {
        return s.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", "");
    }

    private static boolean matchesName(String name, String query) {
        String q = compact(query);
        String[] words = name.split("[^A-Za-z0-9]+");
        for (int i = 0; i < words.length && !q.isEmpty(); i++) {
            if (compact(String.join("", Arrays.asList(words).subList(i, words.length))).startsWith(q)) return true;
        }
        return false;
    }

    /** Lista fija más lo que devuelve Twelve Data; si el ticker no está, se ofrece tal cual. */
    static List<Hit> stocks(String query, List<Hit> remote, boolean offerUnknown) {
        String q = query.trim().toUpperCase(Locale.ROOT);
        List<Hit> out = new ArrayList<>();
        for (String s : STOCKS) {
            String[] p = s.split("=");
            boolean match = q.isEmpty() || p[0].startsWith(q) || matchesName(p[1], q);
            if (match && out.size() < (q.isEmpty() ? 3 : 5)) {
                Hit hit = Hit.stock(p[0], p[1]);
                if (p[0].equals("SPY") || p[0].equals("QQQ")) hit.kind = "ETF";
                out.add(hit);
            }
        }
        if (offerUnknown && q.matches("[A-Z]{1,5}([.][A-Z])?") && !has(out, Config.STOCK_PREFIX + q)) {
            out.add(Hit.stock(q, L.tr("Buscar como acción", "Search as a stock")));
        }
        List<Hit> found = remote.subList(0, Math.min(remote.size(), 5));
        // Sin removeIf: no existe en Android 6 (API 23).
        for (int i = out.size() - 1; i >= 0; i--) {
            if (has(found, out.get(i).symbol)) out.remove(i);
        }
        out.addAll(found);
        return out;
    }

    private static boolean has(List<Hit> list, String symbol) {
        for (Hit h : list) {
            if (h.symbol.equals(symbol)) return true;
        }
        return false;
    }

    /** Las acciones van primero solo si el texto es exactamente un ticker de la lista fija. */
    static List<Hit> merge(List<Hit> markets, List<Hit> stocks, String query) {
        String q = query.trim().toUpperCase(Locale.ROOT);
        boolean first = false;
        for (String s : STOCKS) first |= s.startsWith(q + "=");
        List<Hit> out = new ArrayList<>(first ? stocks : markets);
        out.addAll(first ? markets : stocks);
        return out;
    }
}
