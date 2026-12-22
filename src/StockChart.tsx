import type { Interval } from './binance';
import { STOCK_PREFIX } from './stockSymbol';

const TV_INTERVALS: Record<Interval, string> = { '1m': '1', '5m': '5', '15m': '15', '1h': '60', '4h': '240', '1d': 'D', '1w': 'W' };

// Iframe directo, como el screener: así el código de TradingView no corre en nuestro origen.
// El formato de esta URL no está documentado; si el gráfico sale vacío, revisarlo aquí.
export function stockChartUrl(symbol: string, interval: Interval): string {
  const config = {
    symbol: symbol.slice(STOCK_PREFIX.length),
    interval: TV_INTERVALS[interval],
    width: '100%',
    height: '100%',
    theme: 'light',
    hide_side_toolbar: false,
    allow_symbol_change: false,
  };
  return `https://www.tradingview-widget.com/embed-widget/advanced-chart/?locale=es#${encodeURIComponent(JSON.stringify(config))}`;
}

export function StockChart({ symbol, interval }: { symbol: string; interval: Interval }) {
  const src = stockChartUrl(symbol, interval);
  // key: cambiar solo el fragmento de la URL no recarga un iframe.
  return (
    <iframe
      key={src}
      title={`Gráfico de ${symbol}`}
      src={src}
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }}
    />
  );
}
