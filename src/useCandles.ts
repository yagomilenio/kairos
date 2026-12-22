import { useCallback, useEffect, useRef, useState } from 'react';
import { mergeCandles, type Interval } from './binance';
import { openCandleFeed } from './candleFeed';
import type { Candle } from './indicators';

interface Options {
  /** Al empezar otra carga (símbolo, temporalidad o clave nuevos). */
  onReset?: () => void;
  /** Cada vela del directo o recuperada tras un corte. */
  onCandle?: (candle: Candle) => void;
}

export function useCandles(symbol: string, interval: Interval, keyVersion: number, options: Options = {}) {
  const [bars, setBars] = useState<Candle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('connecting');
  const barsRef = useRef(bars);
  barsRef.current = bars;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const feedRef = useRef<ReturnType<typeof openCandleFeed> | null>(null);

  useEffect(() => {
    setBars([]);
    setError(null);
    optionsRef.current.onReset?.();
    const feed = openCandleFeed(symbol, interval, {
      onHistory: (rows) => setBars((b) => mergeCandles(rows, b)),
      onUpdate: (rows) => {
        setBars((b) => mergeCandles(b, rows));
        for (const c of rows) optionsRef.current.onCandle?.(c);
      },
      onError: setError,
      onStatus: setStatus,
    });
    feedRef.current = feed;
    return () => feed.close();
  }, [symbol, interval, keyVersion]);

  const needOlder = useCallback(() => {
    const first = barsRef.current[0];
    if (first) feedRef.current?.loadOlder(first.time);
  }, []);

  return { bars, error, status, needOlder };
}
