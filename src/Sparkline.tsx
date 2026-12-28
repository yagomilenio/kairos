/** Mini gráfico de las últimas 24 h (cierres de velas de 1 h) para la lista de favoritos. */
import { useEffect, useState } from 'react';
import { fetchKlines } from './binance';
import { sparklinePoints } from './sparklinePoints';

const WIDTH = 64;
const HEIGHT = 24;
const POLL_MS = 5 * 60_000;

export function Sparkline({ symbol, tone }: { symbol: string; tone: string }) {
  const [closes, setCloses] = useState<number[]>([]);

  useEffect(() => {
    const ac = new AbortController();
    const load = () => {
      if (document.hidden) return;
      fetchKlines(symbol, '1h', 24, undefined, ac.signal).then(
        (candles) => setCloses(candles.map((c) => c.close)),
        // Es un adorno: el precio y sus errores ya se muestran en la fila.
        () => {},
      );
    };
    setCloses([]);
    load();
    const id = setInterval(load, POLL_MS);
    return () => {
      clearInterval(id);
      ac.abort();
    };
  }, [symbol]);

  return (
    <svg className={`spark ${tone}`} width={WIDTH} height={HEIGHT} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
      <polyline points={sparklinePoints(closes, WIDTH, HEIGHT)} fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}
