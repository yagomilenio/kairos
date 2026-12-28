import { tr } from './i18n';
import type { Candle } from './indicators';

/** Formas de representar la serie principal. */
export const CHART_TYPES = ['candles', 'heikin', 'bars', 'line', 'area', 'baseline'] as const;
export type ChartType = (typeof CHART_TYPES)[number];

export const DEFAULT_CHART_TYPE: ChartType = 'candles';

export const CHART_TYPE_LABELS: Record<ChartType, string> = {
  candles: tr('Velas', 'Candles'),
  heikin: 'Heikin Ashi',
  bars: tr('Barras', 'Bars'),
  line: tr('Línea', 'Line'),
  area: tr('Área', 'Area'),
  baseline: 'Baseline',
};

export const isChartType = (v: unknown): v is ChartType => (CHART_TYPES as readonly unknown[]).includes(v);

/**
 * Velas Heikin Ashi. Conserva longitud, tiempos y volumen.
 * close = media de OHLC; open = media del open/close de la vela HA anterior
 * (la primera usa la media de su propio open y close); high/low envuelven el cuerpo.
 */
export function heikinAshi(bars: readonly Candle[]): Candle[] {
  const out: Candle[] = [];
  for (let i = 0; i < bars.length; i++) {
    const b = bars[i];
    const close = (b.open + b.high + b.low + b.close) / 4;
    const prev = out[i - 1];
    const open = prev ? (prev.open + prev.close) / 2 : (b.open + b.close) / 2;
    out.push({
      time: b.time,
      open,
      high: Math.max(b.high, open, close),
      low: Math.min(b.low, open, close),
      close,
      volume: b.volume,
    });
  }
  return out;
}

/** Barras que se pintan para el tipo elegido (los indicadores siguen usando las barras originales). */
export function displayBars(type: ChartType, bars: readonly Candle[]): Candle[] {
  return type === 'heikin' ? heikinAshi(bars) : bars.slice();
}

/** Márgenes de la escala de precio: con volumen activo se reserva el 25 % inferior para el histograma. */
export function priceScaleMargins(volumeOn: boolean): { top: number; bottom: number } {
  return volumeOn ? { top: 0.1, bottom: 0.25 } : { top: 0.1, bottom: 0.1 };
}

/** Barras que se muestran al cargar el gráfico. */
export const INITIAL_VISIBLE_BARS = 150;

/**
 * Precio base de la serie baseline: el cierre de la primera barra de la ventana inicial
 * (las últimas `window`), o 0 si no hay datos. Anclarlo a esa ventana lo mantiene estable
 * cuando se antepone histórico.
 */
export function baselinePrice(bars: readonly Candle[], window: number = INITIAL_VISIBLE_BARS): number {
  if (bars.length === 0) return 0;
  return bars[Math.max(bars.length - window, 0)].close;
}

/** Indicadores con panel propio bajo el precio, en el orden en que se crean. */
const SUB_PANES = [
  ['rsi', 'RSI'], ['macd', 'MACD'], ['kdj', 'KDJ'], ['atr', 'ATR'], ['cci', 'CCI'],
  ['willr', 'Williams %R'], ['momentum', 'Momentum'], ['stoch', tr('Estocástico', 'Stochastic')], ['adx', 'ADX'],
] as const;

export const subPaneLabels = (on: Partial<Record<(typeof SUB_PANES)[number][0], boolean>>): string[] =>
  SUB_PANES.filter(([key]) => on[key]).map(([, label]) => label);
