import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeCandles, type Interval } from './binance';
import { openCandleFeed } from './candleFeed';
import type { Candle } from './indicators';

const EMPTY: Candle[] = [];

interface Options {
  /** Al empezar otra carga (símbolo, temporalidad o clave nuevos). */
  onReset?: () => void;
  /** Cada vela del directo o recuperada tras un corte. */
  onCandle?: (candle: Candle) => void;
}

export function useCandles(symbol: string, interval: Interval, keyVersion: number, options: Options = {}) {
  // Las velas van ligadas a su serie: al cambiar, el primer render ya sale vacío y el gráfico vuelve a encuadrar.
  const series = `${symbol}|${interval}|${keyVersion}`;
  const [data, setData] = useState({ series, bars: EMPTY });
  const bars = data.series === series ? data.bars : EMPTY;
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('connecting');
  const barsRef = useRef(bars);
  barsRef.current = bars;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const feedRef = useRef<ReturnType<typeof openCandleFeed> | null>(null);

  useEffect(() => {
    const update = (next: (b: Candle[]) => Candle[]) =>
      setData((d) => ({ series, bars: next(d.series === series ? d.bars : EMPTY) }));
    update(() => EMPTY);
    setError(null);
    optionsRef.current.onReset?.();
    const feed = openCandleFeed(symbol, interval, {
      onHistory: (rows) => update((b) => mergeCandles(rows, b)),
      onUpdate: (rows) => {
        update((b) => mergeCandles(b, rows));
        for (const c of rows) optionsRef.current.onCandle?.(c);
      },
      onError: setError,
      onStatus: setStatus,
    });
    feedRef.current = feed;
    return () => feed.close();
  }, [symbol, interval, keyVersion, series]);

  const needOlder = useCallback(() => {
    const first = barsRef.current[0];
    if (first) feedRef.current?.loadOlder(first.time);
  }, []);

  return { bars, error, status, needOlder };
}
