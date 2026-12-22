import { Chart } from './Chart';
import { ChartLoader } from './ChartLoader';
import type { ChartType } from './chartTypes';
import { INTERVAL_MS, type Interval } from './binance';
import { intervalsFor } from './market';
import { isStockSymbol } from './stockSymbol';
import { useCandles } from './useCandles';
import type { Drawing } from './drawings';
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
  // Sin keyVersion: App vuelve a montar el panel al guardar una clave.
  const { bars, error, needOlder } = useCandles(symbol, interval, 0);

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
