/** El símbolo que Android pide abrir al pulsar un widget o una notificación. */
import { isValidSymbol, normalizeSymbol } from './settings';

type Handler = (symbol: string) => void;

let pending: string | null = null;
let handler: Handler | null = null;

export function deliverSymbol(raw: unknown): void {
  if (typeof raw !== 'string') return;
  const symbol = normalizeSymbol(raw);
  if (!isValidSymbol(symbol)) return;
  if (handler) handler(symbol);
  else pending = symbol;
}

export function onOpenSymbol(h: Handler): () => void {
  handler = h;
  if (pending !== null) {
    const symbol = pending;
    pending = null;
    h(symbol);
  }
  return () => {
    if (handler === h) handler = null;
  };
}
