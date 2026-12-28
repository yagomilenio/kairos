import type { CoinMarket } from './coingecko';
import { adx, atr, cci, momentum, stochastic, williamsR, type Candle, lastOf } from './indicators';
import {
  avgVolume,
  beta,
  distancePct,
  extremes,
  PERF_PERIODS,
  performance,
  volatility,
  ytdPerformance,
  type PerfKey,
} from './marketStats';
import { dropOpenCandle, levelOf, type RatingLevel, type ScreenerMetrics } from './screener';
import { rangePosition24h, spreadPct, type Ticker24h } from './ticker';
import { fixed, signedPct, significant, toneClass } from './format';
import { tr } from './i18n';

/**
 * Registro de columnas del screener. Cada columna declara de qué fuente sale su dato,
 * así el cargador descarga solo lo que necesitan las columnas visibles.
 * La columna Símbolo no está aquí: es fija y se ordena aparte.
 * Los rating/tendencia son heurísticas descriptivas, no recomendaciones.
 */

export type Source = 'interval' | 'ticker' | 'daily' | 'markets';
export type Category = 'price' | 'technical' | 'performance' | 'risk' | 'volume' | 'market';
export type FormatKind =
  | 'price'
  | 'pct'
  | 'pctPlain'
  | 'pct3'
  | 'compact'
  | 'multiple'
  | 'int'
  | 'd1'
  | 'd2'
  | 'sig3'
  | 'trend'
  | 'rating';

export const DAY_MS = 86_400_000;

/** Todo lo que puede necesitar el cálculo de una fila. Una fuente aún no cargada es undefined. */
export interface RowContext {
  /** Resultado de analyze() sobre las velas cerradas del intervalo elegido. */
  metrics?: ScreenerMetrics | null;
  /** Velas cerradas del intervalo elegido. */
  candles?: Candle[] | null;
  ticker?: Ticker24h | null;
  /** Velas diarias ascendentes; la última puede estar abierta. */
  daily?: Candle[] | null;
  /** Cuándo se pidieron las velas diarias; decide cuál estaba ya cerrada. Por defecto, now. */
  dailyAt?: number;
  /** Velas diarias de BTCUSDT, referencia de la beta. */
  btcDaily?: Candle[] | null;
  /** null = CoinGecko no conoce el símbolo. */
  market?: CoinMarket | null;
  now: number;
}

export interface ColumnDef {
  key: string;
  label: string;
  title: string;
  category: Category;
  /** Fuentes de datos que hay que cargar para calcularla. */
  needs: readonly Source[];
  /** Velas diarias mínimas necesarias (si usa 'daily'). */
  dailyDays?: number;
  /** Necesita las velas diarias de BTC. */
  needsBtc?: boolean;
  format: FormatKind;
  /** Colorea en verde/rojo según el signo del valor. */
  signed?: boolean;
  /** Dirección del primer clic al ordenar (por defecto 'desc'). */
  firstDir?: 'asc' | 'desc';
  compute: (ctx: RowContext) => number | null;
}

export const CATEGORY_LABEL: Record<Category, string> = {
  price: tr('Precio y 24 h', 'Price and 24h'),
  technical: tr('Técnicos', 'Technicals'),
  performance: tr('Rendimiento', 'Performance'),
  risk: tr('Riesgo', 'Risk'),
  volume: tr('Volumen', 'Volume'),
  market: tr('Mercado', 'Market'),
};

const finite = (v: number | null | undefined): number | null => (v !== null && v !== undefined && Number.isFinite(v) ? v : null);
const closed = (ctx: RowContext): Candle[] => ctx.candles ?? [];

/** Precio vivo si hay ticker; si no, el cierre de la última vela diaria. */
function livePrice(ctx: RowContext): number | null {
  const t = ctx.ticker?.lastPrice ?? null;
  if (t !== null) return t;
  const d = ctx.daily;
  return d && d.length > 0 ? finite(d[d.length - 1].close) : null;
}

/** Pares cotizados en dólares o en una stablecoin de dólar. */
const USD_PAIR = /(USDT|USDC|FDUSD|BUSD|TUSD|USDP|DAI)$/;

/** Precio vivo comparable con las cifras en USD de CoinGecko; null en pares como ETHBTC o BTCEUR. */
function usdPrice(ctx: RowContext): number | null {
  return ctx.ticker && USD_PAIR.test(ctx.ticker.symbol) ? livePrice(ctx) : null;
}

const TREND_VALUE = { up: 1, flat: 0, down: -1 } as const;

const PERF_LABEL: Record<PerfKey, string> = {
  perf1d: '1D',
  perf5d: '5D',
  perf1w: tr('1S', '1W'),
  perf1m: '1M',
  perf3m: '3M',
  perf6m: '6M',
  perf1y: tr('1A', '1Y'),
  perf3y: tr('3A', '3Y'),
  perf5y: tr('5A', '5Y'),
  perf10y: tr('10A', '10Y'),
};

const perfColumns: ColumnDef[] = (Object.keys(PERF_PERIODS) as PerfKey[]).map((k) => ({
  key: k,
  label: tr(`Rend. ${PERF_LABEL[k]}`, `${PERF_LABEL[k]} perf.`),
  title: tr(
    `Variación del último cierre diario frente al de hace ${PERF_PERIODS[k]} ${PERF_PERIODS[k] === 1 ? 'día' : 'días'} (incluye la vela de hoy, aún abierta)`,
    `Change of the last daily close versus ${PERF_PERIODS[k]} ${PERF_PERIODS[k] === 1 ? 'day' : 'days'} ago (includes today's candle, still open)`,
  ),
  category: 'performance' as const,
  needs: ['daily'] as const,
  dailyDays: PERF_PERIODS[k] + 1,
  format: 'pct' as const,
  signed: true,
  compute: (ctx: RowContext) => (ctx.daily ? performance(ctx.daily, PERF_PERIODS[k]) : null),
}));

/** Nombre visible: la columna de cierre dice de qué intervalo es. */
export const columnLabel = (c: ColumnDef, interval: string): string => (c.key === 'price' ? `${c.label} ${interval}` : c.label);

export const COLUMNS: readonly ColumnDef[] = [
  /* ---- precio y 24 h ---- */
  {
    key: 'price',
    label: tr('Cierre', 'Close'),
    title: tr('Cierre de la última vela cerrada del intervalo', 'Close of the last closed candle of the interval'),
    category: 'price',
    needs: ['interval'],
    format: 'price',
    compute: (c) => c.metrics?.price ?? null,
  },
  {
    key: 'last',
    label: tr('Último', 'Last'),
    title: tr('Último precio negociado (ticker 24 h)', 'Last traded price (24h ticker)'),
    category: 'price',
    needs: ['ticker'],
    format: 'price',
    compute: (c) => c.ticker?.lastPrice ?? null,
  },
  {
    key: 'change24h',
    label: tr('Cambio 24h', '24h change'),
    title: tr('Variación porcentual en las últimas 24 horas', 'Percentage change over the last 24 hours'),
    category: 'price',
    needs: ['ticker'],
    format: 'pct',
    signed: true,
    compute: (c) => c.ticker?.priceChangePercent ?? null,
  },
  {
    key: 'high24h',
    label: tr('Máx. 24h', '24h high'),
    title: tr('Máximo de las últimas 24 horas', 'Highest price of the last 24 hours'),
    category: 'price',
    needs: ['ticker'],
    format: 'price',
    compute: (c) => c.ticker?.highPrice ?? null,
  },
  {
    key: 'low24h',
    label: tr('Mín. 24h', '24h low'),
    title: tr('Mínimo de las últimas 24 horas', 'Lowest price of the last 24 hours'),
    category: 'price',
    needs: ['ticker'],
    format: 'price',
    compute: (c) => c.ticker?.lowPrice ?? null,
  },
  {
    key: 'range24h',
    label: tr('Rango 24h', '24h range'),
    title: tr('Posición del precio en el rango de 24 h: 0 % mínimo, 100 % máximo', 'Price position within the 24h range: 0% low, 100% high'),
    category: 'price',
    needs: ['ticker'],
    format: 'pctPlain',
    compute: (c) => (c.ticker ? rangePosition24h(c.ticker) : null),
  },
  {
    key: 'spread',
    label: 'Spread',
    title: tr('Diferencia ask - bid en % del punto medio', 'Ask - bid difference as % of the midpoint'),
    category: 'price',
    needs: ['ticker'],
    format: 'pct3',
    firstDir: 'asc',
    compute: (c) => (c.ticker ? spreadPct(c.ticker.bidPrice, c.ticker.askPrice) : null),
  },

  /* ---- técnicos (intervalo elegido) ---- */
  {
    key: 'rsi',
    label: 'RSI 14',
    title: tr('RSI de Wilder, 14 periodos', 'Wilder\'s RSI, 14 periods'),
    category: 'technical',
    needs: ['interval'],
    format: 'd1',
    compute: (c) => c.metrics?.rsi ?? null,
  },
  {
    key: 'macdHist',
    label: 'MACD hist.',
    title: tr('Histograma MACD (12, 26, 9)', 'MACD histogram (12, 26, 9)'),
    category: 'technical',
    needs: ['interval'],
    format: 'sig3',
    signed: true,
    compute: (c) => c.metrics?.macdHist ?? null,
  },
  {
    key: 'trend',
    label: tr('Tendencia', 'Trend'),
    title: tr('EMA 20 frente a EMA 50', 'EMA 20 versus EMA 50'),
    category: 'technical',
    needs: ['interval'],
    format: 'trend',
    signed: true,
    compute: (c) => (c.metrics?.trend ? TREND_VALUE[c.metrics.trend] : null),
  },
  {
    key: 'rvol',
    label: 'RVOL',
    title: tr('Volumen de la última vela cerrada / media de las 20 anteriores', 'Volume of the last closed candle / average of the previous 20'),
    category: 'technical',
    needs: ['interval'],
    format: 'multiple',
    compute: (c) => c.metrics?.rvol ?? null,
  },
  {
    key: 'percentB',
    label: '%B',
    title: tr('%B de Bollinger (20, 2, desviación poblacional)', 'Bollinger %B (20, 2, population deviation)'),
    category: 'technical',
    needs: ['interval'],
    format: 'd2',
    compute: (c) => c.metrics?.percentB ?? null,
  },
  {
    key: 'rating',
    label: 'Rating',
    title: tr('Heurística: suma de señales técnicas. No es una recomendación.', 'Heuristic: sum of technical signals. Not a recommendation.'),
    category: 'technical',
    needs: ['interval'],
    format: 'rating',
    signed: true,
    compute: (c) => c.metrics?.rating?.score ?? null,
  },
  {
    key: 'atrPct',
    label: 'ATR 14 %',
    title: tr('ATR de Wilder (14) como % del último cierre', 'Wilder\'s ATR (14) as % of the last close'),
    category: 'technical',
    needs: ['interval'],
    format: 'pctPlain',
    compute: (c) => {
      const cs = closed(c);
      const a = lastOf(atr(cs, 14));
      const px = cs.length > 0 ? cs[cs.length - 1].close : null;
      return a !== null && px !== null && px > 0 ? (a / px) * 100 : null;
    },
  },
  {
    key: 'stochK',
    label: tr('Estoc. %K', 'Stoch. %K'),
    title: tr('Estocástico lento (14, 3, 3), línea %K', 'Slow stochastic (14, 3, 3), %K line'),
    category: 'technical',
    needs: ['interval'],
    format: 'd1',
    compute: (c) => lastOf(stochastic(closed(c), 14, 3, 3).k),
  },
  {
    key: 'cci',
    label: 'CCI 20',
    title: tr('Commodity Channel Index de Lambert, 20 periodos', 'Lambert\'s Commodity Channel Index, 20 periods'),
    category: 'technical',
    needs: ['interval'],
    format: 'd1',
    signed: true,
    compute: (c) => lastOf(cci(closed(c), 20)),
  },
  {
    key: 'willR',
    label: 'Williams %R',
    title: tr('Williams %R (14), de -100 a 0', 'Williams %R (14), from -100 to 0'),
    category: 'technical',
    needs: ['interval'],
    format: 'd1',
    compute: (c) => lastOf(williamsR(closed(c), 14)),
  },
  {
    key: 'mom',
    label: 'Momentum 10',
    title: tr('Cierre actual menos el de hace 10 velas (en unidades de precio)', 'Current close minus the close 10 candles ago (in price units)'),
    category: 'technical',
    needs: ['interval'],
    format: 'sig3',
    signed: true,
    compute: (c) => lastOf(momentum(closed(c).map((x) => x.close), 10)),
  },
  {
    key: 'adx',
    label: 'ADX 14',
    title: tr('ADX de Wilder (14): fuerza de la tendencia, sin dirección', 'Wilder\'s ADX (14): trend strength, without direction'),
    category: 'technical',
    needs: ['interval'],
    format: 'd1',
    compute: (c) => lastOf(adx(closed(c), 14).adx),
  },

  /* ---- rendimiento (velas diarias) ---- */
  ...perfColumns,
  {
    key: 'ytd',
    label: tr('Rend. YTD', 'YTD perf.'),
    title: tr('Último cierre diario frente al último cierre del año anterior (UTC)', 'Last daily close versus the previous year\'s last close (UTC)'),
    category: 'performance',
    needs: ['daily'],
    dailyDays: 400,
    format: 'pct',
    signed: true,
    compute: (c) => (c.daily ? ytdPerformance(c.daily) : null),
  },

  /* ---- riesgo (velas diarias) ---- */
  {
    key: 'vol30',
    label: tr('Volat. 30d', '30d volat.'),
    title: tr('Desviación típica muestral de los rendimientos log diarios (30), anualizada con raíz de 365', 'Sample standard deviation of daily log returns (30), annualised with the square root of 365'),
    category: 'risk',
    needs: ['daily'],
    dailyDays: 31,
    format: 'pctPlain',
    compute: (c) => (c.daily ? volatility(c.daily, 30) : null),
  },
  {
    key: 'beta90',
    label: 'Beta 90d',
    title: tr('Beta frente a BTCUSDT sobre 90 rendimientos log diarios', 'Beta versus BTCUSDT over 90 daily log returns'),
    category: 'risk',
    needs: ['daily'],
    // Una de margen: BTC y el activo pueden descargarse a distinto lado de la medianoche UTC.
    dailyDays: 92,
    needsBtc: true,
    format: 'd2',
    compute: (c) => (c.daily && c.btcDaily ? beta(c.daily, c.btcDaily, 90) : null),
  },
  {
    key: 'distHigh1y',
    label: tr('Dist. máx. 1A', 'From 1Y high'),
    title: tr('Precio frente al máximo (high) de los últimos 365 días', 'Price versus the high of the last 365 days'),
    category: 'risk',
    needs: ['daily'],
    dailyDays: 365,
    format: 'pct',
    signed: true,
    compute: (c) => {
      const e = c.daily ? extremes(c.daily, 365) : null;
      const px = c.daily && c.daily.length > 0 ? c.daily[c.daily.length - 1].close : null;
      return e && px !== null ? distancePct(px, e.high) : null;
    },
  },
  {
    key: 'distLow1y',
    label: tr('Dist. mín. 1A', 'From 1Y low'),
    title: tr('Precio frente al mínimo (low) de los últimos 365 días', 'Price versus the low of the last 365 days'),
    category: 'risk',
    needs: ['daily'],
    dailyDays: 365,
    format: 'pct',
    signed: true,
    compute: (c) => {
      const e = c.daily ? extremes(c.daily, 365) : null;
      const px = c.daily && c.daily.length > 0 ? c.daily[c.daily.length - 1].close : null;
      return e && px !== null ? distancePct(px, e.low) : null;
    },
  },

  /* ---- volumen ---- */
  {
    key: 'quoteVol24h',
    label: 'Vol. 24h',
    title: tr('Importe negociado en 24 h, en el activo de cotización', 'Amount traded in 24h, in the quote asset'),
    category: 'volume',
    needs: ['ticker'],
    format: 'compact',
    compute: (c) => c.ticker?.quoteVolume ?? null,
  },
  {
    key: 'trades24h',
    label: tr('Operaciones 24h', '24h trades'),
    title: tr('Número de operaciones en 24 h', 'Number of trades in 24h'),
    category: 'volume',
    needs: ['ticker'],
    format: 'compact',
    compute: (c) => c.ticker?.trades ?? null,
  },
  {
    key: 'avgVol30',
    label: tr('Vol. medio 30d', '30d avg. vol.'),
    title: tr('Volumen diario medio de 30 velas cerradas, en unidades del activo base', 'Average daily volume of 30 closed candles, in base asset units'),
    category: 'volume',
    needs: ['daily'],
    dailyDays: 32,
    format: 'compact',
    compute: (c) => (c.daily ? avgVolume(dropOpenCandle(c.daily, '1d', c.dailyAt ?? c.now), 30) : null),
  },

  /* ---- mercado (CoinGecko) ---- */
  {
    key: 'marketCap',
    label: tr('Cap. mercado', 'Market cap'),
    title: tr('Capitalización de mercado en USD (CoinGecko)', 'Market capitalisation in USD (CoinGecko)'),
    category: 'market',
    needs: ['markets'],
    format: 'compact',
    compute: (c) => c.market?.marketCap ?? null,
  },
  {
    key: 'rank',
    label: 'Ranking',
    title: tr('Posición por capitalización (CoinGecko). Por ticker puede no ser la moneda listada en Binance.', 'Rank by market cap (CoinGecko). Matched by ticker, it may not be the coin listed on Binance.'),
    category: 'market',
    needs: ['markets'],
    format: 'int',
    firstDir: 'asc',
    compute: (c) => c.market?.rank ?? null,
  },
  {
    key: 'fdv',
    label: 'FDV',
    title: tr('Valoración totalmente diluida en USD (CoinGecko)', 'Fully diluted valuation in USD (CoinGecko)'),
    category: 'market',
    needs: ['markets'],
    format: 'compact',
    compute: (c) => c.market?.fdv ?? null,
  },
  {
    key: 'circSupply',
    label: tr('Suministro circ.', 'Circ. supply'),
    title: tr('Suministro circulante (CoinGecko)', 'Circulating supply (CoinGecko)'),
    category: 'market',
    needs: ['markets'],
    format: 'compact',
    compute: (c) => c.market?.circulatingSupply ?? null,
  },
  {
    key: 'maxSupply',
    label: tr('Suministro máx.', 'Max. supply'),
    title: tr('Suministro máximo (CoinGecko); vacío si no tiene tope', 'Maximum supply (CoinGecko); empty if uncapped'),
    category: 'market',
    needs: ['markets'],
    format: 'compact',
    compute: (c) => c.market?.maxSupply ?? null,
  },
  {
    key: 'circOfMax',
    label: tr('% circulante', '% circulating'),
    title: tr('Suministro circulante / suministro máximo', 'Circulating supply / maximum supply'),
    category: 'market',
    needs: ['markets'],
    format: 'pctPlain',
    compute: (c) => {
      const m = c.market;
      return m && m.circulatingSupply !== null && m.maxSupply !== null && m.maxSupply > 0
        ? (m.circulatingSupply / m.maxSupply) * 100
        : null;
    },
  },
  {
    key: 'distAth',
    label: 'Dist. ATH',
    title: tr('Precio frente al máximo histórico de CoinGecko', 'Price versus CoinGecko\'s all-time high'),
    category: 'market',
    needs: ['markets', 'ticker'],
    format: 'pct',
    signed: true,
    compute: (c) => {
      const px = usdPrice(c);
      const ath = c.market?.ath ?? null;
      return px !== null && ath !== null ? distancePct(px, ath) : null;
    },
  },
  {
    key: 'distAtl',
    label: 'Dist. ATL',
    title: tr('Precio frente al mínimo histórico de CoinGecko', 'Price versus CoinGecko\'s all-time low'),
    category: 'market',
    needs: ['markets', 'ticker'],
    format: 'pct',
    signed: true,
    compute: (c) => {
      const px = usdPrice(c);
      const atl = c.market?.atl ?? null;
      return px !== null && atl !== null ? distancePct(px, atl) : null;
    },
  },
];

export const COLUMN_BY_KEY: Readonly<Record<string, ColumnDef>> = Object.fromEntries(COLUMNS.map((c) => [c.key, c]));

/** Columnas que se muestran por defecto: las que ya tenía el screener. */
export const DEFAULT_COLUMN_KEYS: readonly string[] = ['price', 'rsi', 'macdHist', 'trend', 'rvol', 'percentB', 'rating'];

export const isColumnKey = (k: unknown): k is string => typeof k === 'string' && Object.prototype.hasOwnProperty.call(COLUMN_BY_KEY, k);

/** Mueve una columna un puesto (-1 antes, 1 después). Fuera de rango, deja el orden igual. */
export function moveColumn(keys: readonly string[], key: string, delta: -1 | 1): string[] {
  const next = [...keys];
  const from = next.indexOf(key);
  const to = from + delta;
  if (from < 0 || to < 0 || to >= next.length) return next;
  [next[from], next[to]] = [next[to]!, next[from]!];
  return next;
}

const fold = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Búsqueda en etiqueta y descripción, sin distinguir mayúsculas ni acentos. */
export function matchesColumn(col: ColumnDef, query: string): boolean {
  return fold(`${col.label} ${col.title ?? ''}`).includes(fold(query.trim()));
}

export interface Requirements {
  interval: boolean;
  ticker: boolean;
  markets: boolean;
  /** Velas diarias a descargar por símbolo; 0 = ninguna. */
  dailyDays: number;
  btc: boolean;
}

/** Lo que hay que cargar para las columnas indicadas. Claves desconocidas se ignoran. */
export function requirements(keys: readonly string[]): Requirements {
  const r: Requirements = { interval: false, ticker: false, markets: false, dailyDays: 0, btc: false };
  for (const k of keys) {
    const col = COLUMN_BY_KEY[k];
    if (!col) continue;
    for (const s of col.needs) {
      if (s === 'daily') r.dailyDays = Math.max(r.dailyDays, col.dailyDays ?? 0);
      else r[s] = true;
    }
    if (col.needsBtc) r.btc = true;
  }
  if (r.btc) r.dailyDays = Math.max(r.dailyDays, 1);
  return r;
}

/** Valores de las columnas indicadas para una fila. Una fuente sin cargar da null, nunca lanza. */
export function computeRow(keys: readonly string[], ctx: RowContext): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const k of keys) {
    const col = COLUMN_BY_KEY[k];
    if (!col) continue;
    try {
      out[k] = finite(col.compute(ctx));
    } catch {
      out[k] = null;
    }
  }
  return out;
}

/* ---------- formato ---------- */

export const TREND_LABEL: Record<'up' | 'down' | 'flat', string> = { up: tr('Alcista', 'Bullish'), down: tr('Bajista', 'Bearish'), flat: tr('Plana', 'Flat') };
export const RATING_LABEL: Record<RatingLevel, string> = {
  strong_bull: tr('Muy alcista', 'Very bullish'),
  bull: tr('Alcista', 'Bullish'),
  neutral: 'Neutral',
  bear: tr('Bajista', 'Bearish'),
  strong_bear: tr('Muy bajista', 'Very bearish'),
};

export const DASH = '—';

function compact(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e12) return `${fixed(v / 1e12, 2)}T`;
  if (a >= 1e9) return `${fixed(v / 1e9, 2)}B`;
  if (a >= 1e6) return `${fixed(v / 1e6, 2)}M`;
  if (a >= 1e3) return `${fixed(v / 1e3, 2)}K`;
  return fixed(v, a >= 100 ? 0 : 2);
}

export function formatValue(kind: FormatKind, v: number | null): string {
  if (v === null) return DASH;
  switch (kind) {
    case 'price':
      return v >= 10 ? fixed(v, 2) : v >= 1 ? fixed(v, 4) : significant(v, 4);
    case 'pct':
      return signedPct(v);
    case 'pctPlain':
      return `${fixed(v, 2)}%`;
    case 'pct3':
      return `${fixed(v, 3)}%`;
    case 'compact':
      return compact(v);
    case 'multiple':
      return `${fixed(v, 2)}x`;
    case 'int':
      return String(Math.round(v));
    case 'd1':
      return fixed(v, 1);
    case 'd2':
      return fixed(v, 2);
    case 'sig3':
      return significant(v, 3);
    case 'trend':
      return v > 0 ? TREND_LABEL.up : v < 0 ? TREND_LABEL.down : TREND_LABEL.flat;
    case 'rating':
      return `${RATING_LABEL[levelOf(v)]} (${v > 0 ? '+' : ''}${v})`;
  }
}

/** Clase CSS de color según el signo; las columnas sin `signed` no se colorean. */
export function signClass(col: ColumnDef, v: number | null): string {
  if (!col.signed || v === null || v === 0) return '';
  if (col.format === 'pct' || col.format === 'pct3') return toneClass(v, col.format === 'pct3' ? 3 : 2);
  return v > 0 ? 'pos' : 'neg';
}

/** Ordena sin mutar; los valores null van siempre al final, sea cual sea la dirección. */
export function sortNullsLast<T>(rows: readonly T[], value: (row: T) => number | string | null, dir: 'asc' | 'desc'): T[] {
  const sign = dir === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = value(a);
    const vb = value(b);
    if (va === null && vb === null) return 0;
    if (va === null) return 1;
    if (vb === null) return -1;
    if (typeof va === 'string' && typeof vb === 'string') return sign * va.localeCompare(vb);
    return sign * ((va as number) - (vb as number));
  });
}
