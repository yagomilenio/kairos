import { tr } from './i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchMarkets, marketName, searchMarkets, splitSymbol, type Market } from './search';
import { combineStocks, findStocks, mergeResults } from './results';
import { isValidSymbol } from './settings';
import { searchStocks } from './twelvedata';
import { sahmkKey, searchSahmk } from './sahmk';
import { typedOanor } from './oanor';
import { CA_STOCK_PREFIX, symbolLabel, type StockMatch } from './stockSymbol';
import { LOCALE, toneClass } from './format';

const price = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 6 });
const pct = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' });

/** Los precios caducan: pasado este tiempo se vuelve a pedir la lista al abrir. */
const STALE_MS = 60_000;

interface Props {
  value: string;
  onSelect: (symbol: string) => void;
}

export function SymbolSearch({ value, onSelect }: Props) {
  /** null = sin editar: el campo muestra el símbolo actual. */
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [markets, setMarkets] = useState<Market[]>([]);
  const [failed, setFailed] = useState(false);
  const fetchedAt = useRef(0);
  const input = useRef<HTMLInputElement>(null);

  const query = (draft ?? '').trim();
  const [remote, setRemote] = useState<{ query: string; hits: StockMatch[]; error?: boolean; saudiError?: string }>({ query: '', hits: [] });

  // La lista fija no cubre todo el mercado: se completa con el buscador de Twelve Data.
  useEffect(() => {
    if (query.length < 2) return;
    const ac = new AbortController();
    const id = setTimeout(() => {
      // cada fuente falla por separado: sin Twelve Data siguen saliendo los de Tadawul, y al revés
      const saudi: Promise<{ hits: StockMatch[]; error?: string }> = sahmkKey()
        ? searchSahmk(query).then(
            (rows) => ({ hits: rows.map((c): StockMatch => ({ symbol: `SA:${c.ticker}`, ticker: c.ticker, name: c.name, exchange: 'Tadawul', kind: c.etf ? 'ETF' : undefined })) }),
            (e: Error) => ({ hits: [], error: e instanceof TypeError ? tr('No se ha podido buscar en Tadawul.', 'Could not search Tadawul.') : e.message }),
          )
        : Promise.resolve({ hits: [] });
      const others = searchStocks(query, ac.signal).then(
        (hits) => ({ hits, error: false }),
        () => ({ hits: [] as StockMatch[], error: true }),
      );
      void Promise.all([saudi, others]).then(([local, world]) => {
        // Una búsqueda cancelada no es un fallo.
        if (ac.signal.aborted) return;
        const hits = [...local.hits, ...world.hits.filter((h) => !local.hits.some((l) => l.symbol === h.symbol))];
        setRemote({ query, hits, error: world.error, saudiError: local.error });
      });
    }, 400);
    return () => {
      clearTimeout(id);
      ac.abort();
    };
  }, [query]);
  const results = useMemo(
    () => {
      const local = findStocks(query, markets.length > 0);
      const found = remote.query === query ? remote.hits : [];
      return mergeResults(searchMarkets(markets, query, query ? 8 : 5, splitSymbol(value)?.quote), combineStocks(local, [...typedOanor(query), ...found.slice(0, 5)]), query);
    },
    [markets, query, remote, value],
  );

  // La lista puede salirse de una ventana baja: la opción activa tiene que seguir a la vista.
  const activeSymbol = results[active]?.symbol;
  useEffect(() => {
    if (open) document.getElementById(`search-${activeSymbol}`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, activeSymbol]);

  const load = () => {
    if (Date.now() - fetchedAt.current < STALE_MS) return;
    fetchedAt.current = Date.now();
    setFailed(false);
    fetchMarkets()
      .then(setMarkets)
      .catch(() => {
        fetchedAt.current = 0;
        setFailed(true);
      });
  };

  const close = () => {
    setOpen(false);
    setDraft(null);
    setActive(0);
  };

  const pick = (symbol: string) => {
    onSelect(symbol);
    close();
    input.current?.blur();
  };

  // «/» o Ctrl/Cmd+K llevan al buscador desde cualquier sitio.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      const slash = e.key === '/' && tag !== 'INPUT' && tag !== 'TEXTAREA';
      if (slash || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="search">
      <input
        ref={input}
        className="sym"
        role="combobox"
        enterKeyHint="search"
        aria-label={tr('Símbolo', 'Symbol')}
        aria-expanded={open}
        aria-controls="search-results"
        aria-activedescendant={open && results[active] ? `search-${results[active].symbol}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={draft ?? symbolLabel(value)}
        onFocus={(e) => {
          e.target.select();
          setOpen(true);
          load();
        }}
        onBlur={close}
        onChange={(e) => {
          setDraft(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            const step = e.key === 'ArrowDown' ? 1 : -1;
            setOpen(true);
            if (results.length > 0) setActive((i) => (i + step + results.length) % results.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            // Intro sin haber escrito ni movido la selección solo cierra
            if (draft === null && active === 0) {
              close();
              input.current?.blur();
              return;
            }
            if (draft !== null && !query) return;
            // lo escrito solo se acepta si no hay lista con la que comprobarlo
            const symbol = results[active]?.symbol ?? (failed && isValidSymbol(query) ? query : undefined);
            if (symbol) pick(symbol);
          } else if (e.key === 'Escape') {
            close();
            input.current?.blur();
          }
        }}
      />
      {open && (
        <ul id="search-results" className="search-results" role="listbox" aria-label={tr('Resultados', 'Results')}>
          {results.map((m, i) => (
            <li
              key={m.symbol}
              className={'ticker' in m ? 'stock' : undefined}
              id={`search-${m.symbol}`}
              role="option"
              aria-selected={i === active}
              // mousedown y no click: el blur del campo cerraría la lista antes
              onMouseDown={(e) => {
                e.preventDefault();
                pick(m.symbol);
              }}
              onMouseMove={() => setActive(i)}
            >
              {'ticker' in m ? (
                <>
                  <span>
                    <strong>{m.ticker}</strong>
                  </span>
                  <span className="muted name">{m.name}</span>
                  <span className="muted num">{(m.kind === 'Fondo' ? tr('Fondo', 'Fund') : (m.kind ?? tr('Acción', 'Stock'))) + (m.symbol.startsWith(CA_STOCK_PREFIX) ? ' · Toronto' : m.exchange ? ` · ${m.exchange}` : '')}</span>
                </>
              ) : (
                <>
                  <span>
                    <strong>{m.base}</strong>
                    <span className="muted">/{m.quote}</span>
                  </span>
                  <span className="muted name">{marketName(m.base)}</span>
                  <span className="num">{price.format(m.price)}</span>
                  <span className={`num ${toneClass(m.changePct)}`}>{pct.format(m.changePct)}{tr(' %', '%')}</span>
                </>
              )}
            </li>
          ))}
          {remote.error && remote.query === query && <li className="muted empty">{tr('No se ha podido buscar en las acciones.', 'Could not search stocks.')}</li>}
          {remote.saudiError && remote.query === query && <li className="muted empty">{remote.saudiError}</li>}
          {results.length === 0 && (
            <li className="muted empty">
              {failed ? tr('No se pudo cargar la lista. Escribe el símbolo y pulsa Intro.', 'Could not load the list. Type the symbol and press Enter.') : markets.length === 0 ? tr('Cargando…', 'Loading…') : tr('Sin resultados', 'No results')}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
