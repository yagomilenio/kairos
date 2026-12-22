import { useCallback, useEffect, useRef, useState } from 'react';
import { Chart } from './Chart';
import { ChartLoader } from './ChartLoader';
import type { ChartType } from './chartTypes';
import { backfillLimit, INTERVAL_MS, mergeCandles, minIntervalMs, type Interval } from './binance';
import { fetchCandles, fetchOlderCandles, openCandleStream, intervalsFor } from './market';
import { isStockSymbol } from './stockSymbol';
import { RateLimitError } from './rateLimit';
import type { Drawing } from './drawings';
import type { Candle } from './indicators';
import type { IndicatorToggles } from './settings';

interface Props {
  symbol: string;
  interval: Interval;
  indicators: IndicatorToggles;
  chartType: ChartType;
  drawings: Drawing[];
  onInterval: (iv: Interval) => void;
  onClose: () => void;
}

const noop = () => {};

/** Gráfico adicional de solo lectura. Se monta con `key` por símbolo e intervalo: cada par empieza de cero. */
export function Pane({ symbol, interval, indicators, chartType, drawings, onInterval, onClose }: Props) {
  const [bars, setBars] = useState<Candle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const barsRef = useRef(bars);
  barsRef.current = bars;
  const loadingOlder = useRef(false);

  useEffect(() => {
    const ac = new AbortController();
    const load = (limit: number) =>
      fetchCandles(symbol, interval, limit, ac.signal).then((rows) => {
        if (!ac.signal.aborted) setBars((b) => mergeCandles(rows, b));
      });
    load(1000).catch((e: unknown) => {
      if (!ac.signal.aborted && !(e instanceof RateLimitError)) setError(e instanceof Error ? e.message : String(e));
    });
    const stream = openCandleStream(symbol, interval, {
      onEvent: (e) => setBars((b) => mergeCandles(b, [e.candle])),
      onStatus: noop,
      onReconnect: () => {
        const last = barsRef.current[barsRef.current.length - 1];
        fetchCandles(symbol, interval, backfillLimit(last?.time, Date.now(), minIntervalMs(interval)), ac.signal)
          .then((rows) => setBars((b) => mergeCandles(b, rows)))
          .catch(noop);
      },
    });
    return () => {
      ac.abort();
      stream.close();
    };
  }, [symbol, interval]);

  const needOlder = useCallback(() => {
    const first = barsRef.current[0];
    if (loadingOlder.current || !first) return;
    loadingOlder.current = true;
    fetchOlderCandles(symbol, interval, first.time)
      .then((rows) => setBars((b) => mergeCandles(rows, b)))
      .catch(noop)
      .finally(() => {
        loadingOlder.current = false;
      });
  }, [symbol, interval]);

  return (
    <div className="pane">
      <div className="pane-bar">
        <select aria-label="Temporalidad del panel" value={interval} onChange={(e) => onInterval(e.target.value as Interval)}>
          {intervalsFor(symbol).map((iv) => (
            <option key={iv}>{iv}</option>
          ))}
        </select>
        <button className="x" aria-label="Cerrar panel" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="pane-plot">
        {error && <div className="error">{error}</div>}
        {!error && <ChartLoader empty={bars.length === 0} isStock={isStockSymbol(symbol)} />}
        <Chart
          bars={bars}
          ivMs={INTERVAL_MS[interval]}
          indicators={indicators}
          chartType={chartType}
          drawings={drawings}
          selectedId={null}
          tool="cursor"
          readOnly
          onCreate={noop}
          onSelect={noop}
          onEdit={noop}
          onNeedOlder={needOlder}
        />
      </div>
    </div>
  );
}
