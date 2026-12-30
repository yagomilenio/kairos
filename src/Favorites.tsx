import { tr } from './i18n';
import { AfricanMarkets } from './AfricanMarkets';
/** Inicio de la app: buscador, screener y los favoritos (la watchlist) con precio y variación. */
import { useEffect, useState } from 'react';
import { formatValue } from './columns';
import { LOCALE, toneClass } from './format';
import { errMsg } from './errMsg';
import { Logo } from './Logo';
import { Sparkline } from './Sparkline';
import { stockKey } from './market';
import { pollableStocks } from './watchAlerts';
import { isSparceroSymbol, SPARCERO_ATTRIBUTION } from './sparcero';
import { usesEodhdHistory } from './eodhdHistory';
import { usesJQuants } from './jquants';
import { fetchStockQuote, type Quote, quoteNote } from './quotes';
import { isStockSymbol, symbolLabel } from './stockSymbol';
import { SymbolSearch } from './SymbolSearch';
import { fetchTickers } from './ticker';

const CRYPTO_POLL_MS = 30_000;
const pct = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' });

interface Props {
  symbols: string[];
  current: string;
  /** Cambia al guardar una clave de proveedor: hay que volver a pedir los precios. */
  keyVersion: number;
  onSelect: (symbol: string) => void;
  onScreener: () => void;
  onSettings: () => void;
}

export function Favorites({ symbols, current, keyVersion, onSelect, onScreener, onSettings }: Props) {
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<Record<string, boolean>>({});
  const [cryptoError, setCryptoError] = useState<string | null>(null);
  const list = symbols.join(',');
  const key = stockKey();

  useEffect(() => {
    const ac = new AbortController();
    const all = list ? list.split(',') : [];
    const crypto = all.filter((s) => !isStockSymbol(s));
    const loadCrypto = () => {
      if (document.hidden || crypto.length === 0) return;
      fetchTickers(crypto, ac.signal).then((rows) => {
        const next: Record<string, Quote> = {};
        for (const t of Object.values(rows)) {
          if (t.lastPrice !== null && t.priceChangePercent !== null) next[t.symbol] = { price: t.lastPrice, changePct: t.priceChangePercent };
        }
        setQuotes((q) => ({ ...q, ...next }));
        // Un par que Binance rechaza no viene en la respuesta: que no parezca que sigue cargando.
        setFailed((f) => ({ ...f, ...Object.fromEntries(crypto.filter((s) => !next[s]).map((s) => [s, true])) }));
        setCryptoError(null);
      }, (e: unknown) => {
        if (ac.signal.aborted) return;
        setCryptoError(errMsg(e));
        // Los que ya tenían precio lo conservan; el resto deja de parecer que carga.
        setFailed((f) => ({ ...f, ...Object.fromEntries(crypto.map((s) => [s, true])) }));
      });
    };
    // De una en una: al salir de la pantalla se cancelan las que aún no se han pedido.
    const loadStocks = async () => {
      // Símbolos que han fallado, agrupados por mensaje.
      const errors = new Map<string, string[]>();
      for (const s of all.filter((x) => usesJQuants(x) || usesEodhdHistory(x) || pollableStocks([x], key).length > 0)) {
        try {
          const quote = await fetchStockQuote(s, key, ac.signal);
          setQuotes((q) => ({ ...q, [s]: quote }));
        } catch (e) {
          if (ac.signal.aborted) return;
          const msg = errMsg(e);
          errors.set(msg, [...(errors.get(msg) ?? []), symbolLabel(s)]);
          setError([...errors].map(([m, names]) => `${names.join(', ')}: ${m}`).join(' · '));
          setFailed((f) => ({ ...f, [s]: true }));
        }
      }
    };
    setError(null);
    setCryptoError(null);
    setFailed({});
    loadCrypto();
    void loadStocks();
    const id = setInterval(loadCrypto, CRYPTO_POLL_MS);
    return () => {
      clearInterval(id);
      ac.abort();
    };
  }, [list, key, keyVersion]);

  return (
    <main className="favorites">
      <div className="favorites-head">
        <Logo />
        <div>
          <button onClick={onSettings}>{tr('Ajustes', 'Settings')}</button> <button onClick={onScreener}>Screener</button>
        </div>
      </div>
      <SymbolSearch value={current} onSelect={onSelect} />
      <h2>{tr('Favoritos', 'Favourites')}</h2>
      {(error || cryptoError) && <p className="neg" role="alert">{[error, cryptoError].filter(Boolean).join(' · ')}</p>}
      {symbols.length === 0 && <p className="muted">{tr('Aún no tienes favoritos. Busca un valor y añádelo desde su gráfica.', 'No favourites yet. Search for a symbol and add it from its chart.')}</p>}
      <ul>
        {symbols.map((s) => {
          const q = quotes[s];
          const stock = isStockSymbol(s);
          return (
            <li key={s}>
              <button onClick={() => onSelect(s)}>
                <strong className={isSparceroSymbol(s) ? 'isin' : undefined}>{symbolLabel(s)}</strong>
                {stock ? <span /> : <Sparkline symbol={s} tone={q ? toneClass(q.changePct) : ''} />}
                <span className="num">{q ? `${formatValue('price', q.price)}${quoteNote(q) ? ` (${quoteNote(q)})` : ''}` : stock && !usesJQuants(s) && !usesEodhdHistory(s) && pollableStocks([s], key).length === 0 ? tr('Sin clave', 'No key') : failed[s] ? '—' : '…'}</span>
                <span className={`num ${q ? toneClass(q.changePct) : ''}`}>{q ? `${pct.format(q.changePct)}${tr(' %', '%')}` : ''}</span>
              </button>
            </li>
          );
        })}
      </ul>
      <AfricanMarkets />
      {symbols.some(isSparceroSymbol) && <p className="muted">{SPARCERO_ATTRIBUTION}</p>}
    </main>
  );
}
