import { useEffect, useMemo, useRef, useState } from 'react';
import { fetchMarkets, marketName, searchMarkets, type Market } from './search';
import { mergeResults, POPULAR_STOCKS } from './results';
import { searchStocks, type StockMatch } from './twelvedata';

const price = new Intl.NumberFormat('es-ES', { maximumSignificantDigits: 6 });
const pct = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' });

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
  /** Respuesta de la última búsqueda de acciones, con el texto al que corresponde. */
  const [found, setFound] = useState<{ q: string; list: StockMatch[] }>({ q: '', list: [] });

  useEffect(() => {
    if (!query) return;
    const ac = new AbortController();
    // se espera a que se deje de escribir: el plan gratuito limita las peticiones
    const id = setTimeout(() => {
      searchStocks(query, ac.signal)
        .then((list) => setFound({ q: query, list }))
        .catch(() => {});
    }, 400);
    return () => {
      clearTimeout(id);
      ac.abort();
    };
  }, [query]);

  const results = useMemo(() => {
    const stocks = !query ? POPULAR_STOCKS : found.q === query ? found.list : [];
    return mergeResults(searchMarkets(markets, query, query ? 8 : 5), stocks, query);
  }, [markets, query, found]);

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

  /** Texto actual, para descartar respuestas que llegan cuando ya se ha cambiado o cerrado. */
  const latest = useRef(query);
  latest.current = query;

  /** Enter antes de que responda la búsqueda de acciones: se espera, para no tomar un ticker por un par. */
  const pickWhenFound = (fallback: string) => {
    const asked = query;
    searchStocks(asked)
      .catch((): StockMatch[] => [])
      .then((list) => {
        if (latest.current !== asked) return;
        const hit = list.find((s) => s.ticker === asked.toUpperCase());
        pick(hit?.symbol ?? fallback);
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
        aria-label="Símbolo"
        aria-expanded={open}
        aria-controls="search-results"
        aria-activedescendant={open && results[active] ? `search-${results[active].symbol}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={draft ?? value}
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
            // sin resultados (o sin lista) se acepta lo escrito, como antes
            const symbol = draft === '' ? undefined : (results[active]?.symbol ?? draft);
            if (!symbol) return;
            const text = query.toUpperCase();
            const first = results[0];
            const exact = first && (first.symbol === text || ('base' in first && first.base === text));
            if (query && active === 0 && found.q !== query && !exact) pickWhenFound(symbol);
            else pick(symbol);
          } else if (e.key === 'Escape') {
            close();
            input.current?.blur();
          }
        }}
      />
      {open && (
        <ul id="search-results" className="search-results" role="listbox" aria-label="Resultados">
          {results.map((m, i) => (
            <li
              key={m.symbol}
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
                  <span className="muted num">{m.exchange}</span>
                  <span className="muted num">Acción</span>
                </>
              ) : (
                <>
                  <span>
                    <strong>{m.base}</strong>
                    <span className="muted">/{m.quote}</span>
                  </span>
                  <span className="muted name">{marketName(m.base)}</span>
                  <span className="num">{price.format(m.price)}</span>
                  <span className={`num ${m.changePct >= 0 ? 'pos' : 'neg'}`}>{pct.format(m.changePct)} %</span>
                </>
              )}
            </li>
          ))}
          {results.length === 0 && (
            <li className="muted empty">
              {failed ? 'No se pudo cargar la lista. Escribe el símbolo y pulsa Intro.' : markets.length === 0 ? 'Cargando…' : 'Sin resultados'}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
