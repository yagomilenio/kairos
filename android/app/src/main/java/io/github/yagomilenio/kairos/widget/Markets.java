package io.github.yagomilenio.kairos.widget;

import java.util.LinkedHashMap;
import java.util.Map;

/** Mercados de acciones. La misma tabla que «stockSymbol.ts» y «marketHours.ts». */
final class Markets {
    static final class Market {
        final String country, exchange, zone;
        /** Minutos desde medianoche, hora local; sin zona, manda el calendario de Nueva York o Toronto. */
        final int open, close;

        private Market(String country, String exchange, String zone, int open, int close) {
            this.country = country;
            this.exchange = exchange;
            this.zone = zone;
            this.open = open;
            this.close = close;
        }
    }

    private static final Map<String, Market> ALL = new LinkedHashMap<>();

    static {
        add("US", "United States", "", null, 0, 0);
        add("CA", "Canada", "TSX", null, 0, 0);
        add("ES", "Spain", "BME", "Europe/Madrid", 540, 1050);
        add("DE", "Germany", "XETR", "Europe/Berlin", 540, 1050);
        add("FR", "France", "Euronext", "Europe/Paris", 540, 1050);
        add("GB", "United Kingdom", "LSE", "Europe/London", 480, 990);
        add("NL", "Netherlands", "Euronext", "Europe/Amsterdam", 540, 1050);
        add("BE", "Belgium", "Euronext", "Europe/Brussels", 540, 1050);
        add("PT", "Portugal", "Euronext", "Europe/Lisbon", 480, 990);
        add("IT", "Italy", "MTA", "Europe/Rome", 540, 1050);
        add("CH", "Switzerland", "SIX", "Europe/Zurich", 540, 1050);
        add("SE", "Sweden", "OMX", "Europe/Stockholm", 540, 1050);
        add("NO", "Norway", "OSE", "Europe/Oslo", 540, 990);
        add("DK", "Denmark", "OMXC", "Europe/Copenhagen", 540, 1020);
        add("FI", "Finland", "OMXH", "Europe/Helsinki", 600, 1110);
        add("AT", "Austria", "VSE", "Europe/Vienna", 540, 1050);
        add("PL", "Poland", "GPW", "Europe/Warsaw", 540, 1025);
        add("JP", "Japan", "JPX", "Asia/Tokyo", 540, 930);
        add("HK", "Hong Kong", "HKEX", "Asia/Hong_Kong", 570, 970);
        add("CN", "China", "", "Asia/Shanghai", 570, 900);
        add("IN", "India", "NSE", "Asia/Kolkata", 555, 930);
        add("KR", "South Korea", "KRX", "Asia/Seoul", 540, 930);
        add("TW", "Taiwan", "TWSE", "Asia/Taipei", 540, 810);
        add("SG", "Singapore", "SGX", "Asia/Singapore", 540, 1035);
        add("AU", "Australia", "ASX", "Australia/Sydney", 600, 970);
        add("NZ", "New Zealand", "NZX", "Pacific/Auckland", 600, 1005);
        add("MX", "Mexico", "BMV", "America/Mexico_City", 450, 900);
        add("BR", "Brazil", "Bovespa", "America/Sao_Paulo", 600, 1080);
        add("AR", "Argentina", "BCBA", "America/Argentina/Buenos_Aires", 660, 1020);
        add("CL", "Chile", "BVS", "America/Santiago", 570, 1020);
        add("CO", "Colombia", "BVC", "America/Bogota", 510, 960);
        add("PE", "Peru", "BVL", "America/Lima", 510, 960);
    }

    private static void add(String prefix, String country, String exchange, String zone, int open, int close) {
        ALL.put(prefix, new Market(country, exchange, zone, open, close));
    }

    /** El mercado de un símbolo como «ES:SAN»; null si no es una acción. */
    static Market of(String symbol) {
        int at = symbol.indexOf(':');
        return at < 0 ? null : ALL.get(symbol.substring(0, at));
    }

    /** El símbolo interno de un resultado del buscador, o null si su bolsa no está en la lista. */
    static String symbol(String ticker, String country, String exchange) {
        if (!ticker.matches("[A-Z0-9][A-Z0-9.-]{0,14}")) return null;
        for (Map.Entry<String, Market> e : ALL.entrySet()) {
            Market m = e.getValue();
            if (m.country.equals(country) && (e.getKey().equals("US") || m.exchange.isEmpty() || m.exchange.equals(exchange))) {
                return e.getKey() + ":" + ticker;
            }
        }
        return null;
    }
}
