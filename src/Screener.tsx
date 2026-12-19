import { useEffect, useMemo, useState } from 'react';
import { fetchKlines, INTERVAL_MS, type Interval } from './binance';
import {
  analyze,
  dropOpenCandle,
  mapPool,
  SCREENER_CONCURRENCY,
  SCREENER_LIMIT,
  sortRows,
  type RatingLevel,
  type RowResult,
  type ScreenerMetrics,
  type ScreenerRow,
  type SortDir,
  type SortKey,
  type Trend,
} from './screener';

const COLUMNS: readonly { key: SortKey; label: string; title?: string; num?: boolean }[] = [
  { key: 'symbol', label: 'Símbolo' },
  { key: 'price', label: 'Precio', num: true, title: 'Cierre de la última vela cerrada' },
  { key: 'rsi', label: 'RSI 14', num: true, title: 'RSI de Wilder, 14 periodos' },
  { key: 'macdHist', label: 'MACD hist.', num: true, title: 'Histograma MACD (12, 26, 9)' },
  { key: 'trend', label: 'Tendencia', title: 'EMA 20 frente a EMA 50' },
  { key: 'rvol', label: 'RVOL', num: true, title: 'Volumen de la última vela cerrada / media de las 20 anteriores' },
  { key: 'percentB', label: '%B', num: true, title: '%B de Bollinger (20, 2, desviación poblacional)' },
  { key: 'rating', label: 'Rating', title: 'Heurística: suma de señales técnicas. No es una recomendación.' },
];

const TREND_LABEL: Record<Trend, string> = { up: 'Alcista', down: 'Bajista', flat: 'Plana' };
const RATING_LABEL: Record<RatingLevel, string> = {
  strong_bull: 'Muy alcista',
  bull: 'Alcista',
  neutral: 'Neutral',
  bear: 'Bajista',
  strong_bear: 'Muy bajista',
};

const dash = '—';
const fixed = (v: number | null, d = 2) => (v === null ? dash : v.toFixed(d));
const fmtPrice = (v: number | null) => (v === null ? dash : v >= 1000 ? v.toFixed(2) : v >= 1 ? v.toFixed(4) : v.toPrecision(4));
const signClass = (v: number | null) => (v === null || v === 0 ? '' : v > 0 ? 'pos' : 'neg');

function Cells({ m }: { m: ScreenerMetrics }) {
  const ratingSign = m.rating === null ? null : m.rating.score;
  const trendSign = m.trend === null || m.trend === 'flat' ? null : m.trend === 'up' ? 1 : -1;
  return (
    <>
      <td className="num">{fmtPrice(m.price)}</td>
      <td className="num">{fixed(m.rsi, 1)}</td>
      <td className={`num ${signClass(m.macdHist)}`}>{m.macdHist === null ? dash : m.macdHist.toPrecision(3)}</td>
      <td className={signClass(trendSign)}>{m.trend === null ? dash : TREND_LABEL[m.trend]}</td>
      <td className="num">{m.rvol === null ? dash : `${m.rvol.toFixed(2)}x`}</td>
      <td className="num">{fixed(m.percentB, 2)}</td>
      <td className={signClass(ratingSign)}>{m.rating === null ? dash : `${RATING_LABEL[m.rating.level]} (${m.rating.score > 0 ? '+' : ''}${m.rating.score})`}</td>
    </>
  );
}

interface Props {
  symbols: string[];
  interval: Interval;
  current: string;
  onSelect: (symbol: string) => void;
  onClose: () => void;
}

/**
 * Tabla de screener de la watchlist. Cada símbolo se descarga y calcula por
 * separado: un fallo solo afecta a su fila. El rating es una heurística.
 */
export function Screener({ symbols, interval, current, onSelect, onClose }: Props) {
  const [results, setResults] = useState<Record<string, RowResult>>({});
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: 'symbol', dir: 'asc' });
  const [tick, setTick] = useState(0);
  const symbolsKey = symbols.join(',');

  useEffect(() => {
    const list = symbolsKey ? symbolsKey.split(',') : [];
    const ac = new AbortController();
    setResults(Object.fromEntries(list.map((s) => [s, { status: 'loading' } as RowResult])));
    void mapPool(list, SCREENER_CONCURRENCY, async (symbol) => {
      let next: RowResult;
      try {
        const candles = await fetchKlines(symbol, interval, SCREENER_LIMIT, undefined, ac.signal);
        next = { status: 'ok', metrics: analyze(dropOpenCandle(candles, INTERVAL_MS[interval], Date.now())) };
      } catch (e) {
        next = { status: 'error', error: e instanceof Error ? e.message : String(e) };
      }
      if (!ac.signal.aborted) setResults((r) => ({ ...r, [symbol]: next }));
    });
    return () => ac.abort();
  }, [symbolsKey, interval, tick]);

  const rows = useMemo(() => {
    const list: ScreenerRow[] = symbols.map((s) => ({ symbol: s, ...(results[s] ?? ({ status: 'loading' } as RowResult)) }));
    return sortRows(list, sort.key, sort.dir);
  }, [symbols, results, sort]);

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: key === 'symbol' ? 'asc' : 'desc' }));

  return (
    <section className="screener" aria-label="Screener">
      <div className="screener-head">
        <strong>Screener</strong>
        <span className="muted">
          {interval} · {symbols.length} símbolos
        </span>
        <button onClick={() => setTick((t) => t + 1)}>Actualizar</button>
        <button onClick={onClose}>Cerrar</button>
        <span className="muted note">
          El rating es una heurística orientativa (suma de señales); no es una recomendación de inversión.
        </span>
      </div>
      {symbols.length === 0 ? (
        <div className="muted" style={{ padding: '6px 10px' }}>
          La watchlist está vacía.
        </div>
      ) : (
        <div className="screener-scroll">
          <table>
            <thead>
              <tr>
                {COLUMNS.map((c) => (
                  <th
                    key={c.key}
                    className={c.num ? 'num' : ''}
                    title={c.title}
                    aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button onClick={() => toggleSort(c.key)}>
                      {c.label}
                      {sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr
                  key={row.symbol}
                  className={row.symbol === current ? 'on' : ''}
                  tabIndex={0}
                  onClick={() => onSelect(row.symbol)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onSelect(row.symbol);
                  }}
                >
                  <td>{row.symbol}</td>
                  {row.status === 'loading' && (
                    <td colSpan={COLUMNS.length - 1} className="muted">
                      Cargando…
                    </td>
                  )}
                  {row.status === 'error' && (
                    <td colSpan={COLUMNS.length - 1} className="err" title={row.error}>
                      Error: {row.error.length > 80 ? `${row.error.slice(0, 80)}…` : row.error}
                    </td>
                  )}
                  {row.status === 'ok' && <Cells m={row.metrics} />}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
