import { useEffect, useRef, useState } from 'react';
import { fetchMarkets, QUOTES, splitSymbol } from './search';

interface Props {
  symbol: string;
  onSelect: (symbol: string) => void;
}

/** Cambia la moneda de cotización del par actual. Las acciones no tienen: no se muestra. */
export function QuoteSelect({ symbol, onSelect }: Props) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => setMsg(null), [symbol]);
  const latest = useRef(symbol);
  latest.current = symbol;
  const pair = splitSymbol(symbol);
  if (!pair) return null;

  const change = async (quote: string) => {
    setMsg(null);
    const next = pair.base + quote;
    try {
      const markets = await fetchMarkets();
      // Si entretanto se ha abierto otro valor, la respuesta ya no cuenta.
      if (latest.current !== symbol) return;
      if (markets.some((m) => m.symbol === next)) onSelect(next);
      else setMsg(`Binance no tiene el par ${pair.base}/${quote}`);
    } catch {
      if (latest.current !== symbol) return;
      setMsg('No se pudo comprobar el par');
    }
  };

  return (
    <div className="group">
      <select aria-label="Moneda de cambio" value={pair.quote} onChange={(e) => void change(e.target.value)}>
        {QUOTES.map((q) => (
          <option key={q}>{q}</option>
        ))}
      </select>
      {msg && (
        <span className="sync-msg" role="alert">
          {msg}
        </span>
      )}
    </div>
  );
}
