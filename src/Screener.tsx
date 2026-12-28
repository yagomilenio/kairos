import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchKlines, type Interval } from './binance';
import { baseAsset, getMarkets, memoryStore, type CoinMarket } from './coingecko';
import {
  CATEGORY_LABEL,
  COLUMN_BY_KEY,
  COLUMNS,
  columnLabel,
  computeRow,
  DEFAULT_COLUMN_KEYS,
  formatValue,
  matchesColumn,
  moveColumn,
  requirements,
  signClass,
  sortNullsLast,
  type Category,
  type ColumnDef,
  type RowContext,
} from './columns';
import { fetchDailyHistory } from './history';
import type { Candle } from './indicators';
import { analyze, dropOpenCandle, mapPool, SCREENER_CONCURRENCY, SCREENER_LIMIT, type ScreenerMetrics } from './screener';
import type { Ticker24h } from './ticker';
import { fetchTickers } from './ticker';
import { errMsg } from './errMsg';
import { tr } from './i18n';

type RowData =
  | { status: 'loading' }
  | { status: 'error'; error: string }
  | { status: 'ok'; metrics: ScreenerMetrics | null; candles: Candle[] | null; daily: Candle[] | null; dailyAt: number };

type SortState = { key: string; dir: 'asc' | 'desc' };

const NON_NUMERIC = new Set(['trend', 'rating']);
const isNum = (c: ColumnDef) => !NON_NUMERIC.has(c.format);


interface Props {
  symbols: string[];
  interval: Interval;
  current: string;
  columns: string[];
  onColumnsChange: (keys: string[]) => void;
  onSelect: (symbol: string) => void;
}

/**
 * Tabla de screener de la watchlist con columnas elegibles. Solo se descargan las fuentes
 * que necesitan las columnas visibles. Cada símbolo falla por separado; un fallo de una
 * fuente compartida (ticker, CoinGecko, BTC) deja esas celdas en blanco y se avisa arriba.
 * El rating y la tendencia son heurísticas descriptivas, no recomendaciones.
 */
export function Screener({ symbols, interval, current, columns, onColumnsChange, onSelect }: Props) {
  const [rows, setRows] = useState<Record<string, RowData>>({});
  const [tickers, setTickers] = useState<Record<string, Ticker24h> | null>(null);
  const [markets, setMarkets] = useState<Record<string, CoinMarket | null> | null>(null);
  const [btcDaily, setBtcDaily] = useState<Candle[] | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [sort, setSort] = useState<SortState>({ key: 'symbol', dir: 'asc' });
  const [tick, setTick] = useState(0);
  const pickerRef = useRef<HTMLDetailsElement>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');

  // Mientras el selector de columnas está abierto, Escape y el clic fuera lo cierran.
  // Escape se captura y se detiene para que no llegue al manejador global de App.
  useEffect(() => {
    if (!pickerOpen) return;
    const close = () => {
      if (pickerRef.current) pickerRef.current.open = false;
      setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    const onDown = (e: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) close();
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [pickerOpen]);

  const symbolsKey = symbols.join(',');
  const req = useMemo(() => requirements(columns), [columns]);
  const reqKey = `${req.interval}|${req.ticker}|${req.markets}|${req.dailyDays}|${req.btc}`;

  useEffect(() => {
    const list = symbolsKey ? symbolsKey.split(',') : [];
    const ac = new AbortController();
    const live = () => !ac.signal.aborted;
    const addNote = (m: string) => live() && setNotes((n) => [...n, m]);

    setRows(Object.fromEntries(list.map((s) => [s, { status: 'loading' } as RowData])));
    setTickers(null);
    setMarkets(null);
    setBtcDaily(null);
    setNotes([]);

    if (req.ticker && list.length > 0) {
      fetchTickers(list, ac.signal)
        .then((t) => live() && setTickers(t))
        .catch((e: unknown) => addNote(`${tr('Ticker 24 h', '24h ticker')}: ${errMsg(e)}`));
    }
    if (req.markets && list.length > 0) {
      const bases = list.map(baseAsset).filter((b): b is string => b !== null);
      getMarkets(memoryStore, bases, Date.now(), undefined, ac.signal)
        .then((r) => {
          if (!live()) return;
          setMarkets(r.data);
          if (r.error) addNote(`CoinGecko: ${r.error}`);
        })
        .catch((e: unknown) => addNote(`CoinGecko: ${errMsg(e)}`));
    }
    if (req.btc) {
      fetchDailyHistory('BTCUSDT', req.dailyDays, ac.signal)
        .then((d) => live() && setBtcDaily(d))
        .catch((e: unknown) => addNote(`${tr('BTC diario (beta)', 'BTC daily (beta)')}: ${errMsg(e)}`));
    }

    void mapPool(list, SCREENER_CONCURRENCY, async (symbol) => {
      let next: RowData;
      try {
        const dailyAt = Date.now();
        const [candles, daily] = await Promise.all([
          req.interval ? fetchKlines(symbol, interval, SCREENER_LIMIT, undefined, ac.signal) : Promise.resolve(null),
          req.dailyDays > 0 ? fetchDailyHistory(symbol, req.dailyDays, ac.signal) : Promise.resolve(null),
        ]);
        const closed = candles ? dropOpenCandle(candles, interval, Date.now()) : null;
        next = { status: 'ok', metrics: closed ? analyze(closed) : null, candles: closed, daily, dailyAt };
      } catch (e) {
        next = { status: 'error', error: errMsg(e) };
      }
      if (live()) setRows((r) => ({ ...r, [symbol]: next }));
    });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [symbolsKey, interval, tick, reqKey]);

  const visible = useMemo(() => columns.map((k) => COLUMN_BY_KEY[k]).filter((c): c is ColumnDef => c !== undefined), [columns]);
  const visibleKeys = useMemo(() => visible.map((c) => c.key), [visible]);

  const table = useMemo(() => {
    const now = Date.now();
    const list = symbols.map((symbol) => {
      const row: RowData = rows[symbol] ?? { status: 'loading' };
      let values: Record<string, number | null> = {};
      if (row.status === 'ok') {
        const base = baseAsset(symbol);
        const ctx: RowContext = {
          metrics: row.metrics ?? undefined,
          candles: row.candles ?? undefined,
          daily: row.daily ?? undefined,
          dailyAt: row.dailyAt,
          ticker: tickers ? (tickers[symbol] ?? null) : undefined,
          market: markets ? (base ? (markets[base] ?? null) : null) : undefined,
          btcDaily: btcDaily ?? undefined,
          now,
        };
        values = computeRow(visibleKeys, ctx);
      }
      return { symbol, row, values };
    });
    const value = (r: (typeof list)[number]): number | string | null =>
      sort.key === 'symbol' ? r.symbol : r.row.status === 'ok' ? (r.values[sort.key] ?? null) : null;
    return sortNullsLast(list, value, sort.dir);
  }, [symbols, rows, tickers, markets, btcDaily, visibleKeys, sort]);

  const toggleSort = (key: string) =>
    setSort((s) =>
      s.key === key
        ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: key === 'symbol' ? 'asc' : (COLUMN_BY_KEY[key]?.firstDir ?? 'desc') },
    );

  // Si se oculta la columna por la que se ordena, se vuelve al símbolo.
  useEffect(() => {
    if (sort.key !== 'symbol' && !columns.includes(sort.key)) setSort({ key: 'symbol', dir: 'asc' });
  }, [columns, sort.key]);

  const toggleColumn = (key: string) =>
    onColumnsChange(columns.includes(key) ? columns.filter((k) => k !== key) : [...columns, key]);

  const byCategory = useMemo(() => {
    const m = new Map<Category, ColumnDef[]>();
    for (const c of COLUMNS) {
      if (matchesColumn(c, query)) m.set(c.category, [...(m.get(c.category) ?? []), c]);
    }
    return [...m.entries()];
  }, [query]);

  const span = Math.max(visible.length, 1);

  return (
    <>
      <div className="screener-head">
        <span className="muted">
          {interval} · {symbols.length} {tr('símbolos', 'symbols')} · {visible.length} {tr('columnas', 'columns')}
        </span>
        <details className="col-picker" ref={pickerRef} onToggle={(e) => setPickerOpen(e.currentTarget.open)}>
          <summary>{tr('Columnas', 'Columns')}</summary>
          <div className="col-menu">
            <input type="search" aria-label={tr('Buscar columna', 'Search columns')} placeholder={tr('Buscar columna', 'Search columns')} value={query} onChange={(e) => setQuery(e.target.value)} />
            <button onClick={() => onColumnsChange([...DEFAULT_COLUMN_KEYS])}>{tr('Restaurar predeterminadas', 'Restore defaults')}</button>
            {visible.length > 0 && (
              <fieldset>
                <legend>{tr('Orden', 'Order')}</legend>
                {visible.map((c, i) => (
                  <div key={c.key} className="col-order">
                    <span>{columnLabel(c, interval)}</span>
                    <button aria-label={tr(`Subir ${columnLabel(c, interval)}`, `Move ${columnLabel(c, interval)} up`)} disabled={i === 0} onClick={() => onColumnsChange(moveColumn(columns, c.key, -1))}>
                      ↑
                    </button>
                    <button aria-label={tr(`Bajar ${columnLabel(c, interval)}`, `Move ${columnLabel(c, interval)} down`)} disabled={i === visible.length - 1} onClick={() => onColumnsChange(moveColumn(columns, c.key, 1))}>
                      ↓
                    </button>
                  </div>
                ))}
              </fieldset>
            )}
            {byCategory.length === 0 && <span className="muted">{tr('Sin coincidencias.', 'No matches.')}</span>}
            {byCategory.map(([cat, cols]) => (
              <fieldset key={cat}>
                <legend>{CATEGORY_LABEL[cat]}</legend>
                {cols.map((c) => (
                  <label key={c.key} title={c.title}>
                    <input type="checkbox" checked={columns.includes(c.key)} onChange={() => toggleColumn(c.key)} /> {columnLabel(c, interval)}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </details>
        <button onClick={() => setTick((t) => t + 1)}>{tr('Actualizar', 'Refresh')}</button>
        <span className="muted note">
          {tr('El rating y la tendencia son heurísticas orientativas; no son una recomendación de inversión.', 'Rating and trend are indicative heuristics, not investment advice.')}
        </span>
        <a className="muted note" href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">
          Powered by CoinGecko
        </a>
      </div>
      <div role="status">
        {notes.length > 0 && (
          <div className="err" style={{ padding: '0 10px 6px' }}>
            {notes.join(' · ')}
          </div>
        )}
      </div>
      {symbols.length === 0 ? (
        <div className="muted" style={{ padding: '6px 10px' }}>
          {tr('No hay criptomonedas en la watchlist.', 'There are no cryptocurrencies in the watchlist.')}
        </div>
      ) : (
        <div className="screener-scroll">
          <table>
            <thead>
              <tr>
                <th aria-sort={sort.key === 'symbol' ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button onClick={() => toggleSort('symbol')}>
                    {tr('Símbolo', 'Symbol')}{sort.key === 'symbol' ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                  </button>
                </th>
                {visible.map((c) => (
                  <th
                    key={c.key}
                    className={isNum(c) ? 'num' : ''}
                    title={c.title}
                    aria-sort={sort.key === c.key ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                  >
                    <button onClick={() => toggleSort(c.key)}>
                      {columnLabel(c, interval)}
                      {sort.key === c.key ? (sort.dir === 'asc' ? ' ▲' : ' ▼') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.map(({ symbol, row, values }) => (
                <tr
                  key={symbol}
                  className={symbol === current ? 'on' : ''}
                  aria-current={symbol === current ? 'true' : undefined}
                  tabIndex={0}
                  onClick={() => onSelect(symbol)}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' && e.key !== ' ') return;
                    e.preventDefault(); // Espacio desplazaría la lista
                    onSelect(symbol);
                  }}
                >
                  <td>{symbol}</td>
                  {row.status === 'loading' && (
                    <td colSpan={span} className="muted">
                      {tr('Cargando…', 'Loading…')}
                    </td>
                  )}
                  {row.status === 'error' && (
                    <td colSpan={span} className="err" title={row.error}>
                      Error: {row.error.length > 80 ? `${row.error.slice(0, 80)}…` : row.error}
                    </td>
                  )}
                  {row.status === 'ok' &&
                    visible.map((c) => {
                      const v = values[c.key] ?? null;
                      return (
                        <td key={c.key} className={`${isNum(c) ? 'num' : ''} ${signClass(c, v)}`.trim()}>
                          {formatValue(c.format, v)}
                        </td>
                      );
                    })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
