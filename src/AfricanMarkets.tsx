import { useState } from 'react';
import { errMsg } from './errMsg';
import { LOCALE, toneClass } from './format';
import { tr } from './i18n';
import { type AfricanStock, mansaKey, searchMansa } from './mansa';

const price = new Intl.NumberFormat(LOCALE, { maximumSignificantDigits: 8 });
const pct = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2, minimumFractionDigits: 2, signDisplay: 'exceptZero' });
const date = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit' });

/** Solo con clave guardada. Se busca al enviar, no al teclear: el plan gratuito da 100 consultas al día. */
export function AfricanMarkets() {
  const key = mansaKey();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<AfricanStock[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!key) return null;

  const search = () => {
    const q = query.trim();
    if (!q || busy) return;
    setBusy(true);
    setError(null);
    searchMansa(q, key)
      .then(setHits, (e: unknown) => {
        setHits(null);
        setError(errMsg(e));
      })
      .finally(() => setBusy(false));
  };

  return (
    <section className="african-markets" aria-label={tr('Bolsas africanas', 'African markets')}>
      <h2>{tr('Bolsas africanas', 'African markets')}</h2>
      <input
        aria-label={tr('Buscar en las bolsas africanas', 'Search African markets')}
        enterKeyHint="search"
        maxLength={40}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') search();
        }}
      />{' '}
      <button onClick={search} disabled={busy}>{tr('Buscar', 'Search')}</button>
      {error && <p role="alert">{error}</p>}
      {hits && (
        <ul className="african" aria-live="polite">
          {hits.map((s) => (
            <li key={`${s.exchange}:${s.ticker}`}>
              <strong>{s.ticker}</strong> <span className="muted">{s.name} · {s.exchange}</span>{' '}
              <span className="num">{price.format(s.price)} {s.currency}</span>{' '}
              {s.changePct !== null && <span className={`num ${toneClass(s.changePct)}`}>{pct.format(s.changePct)}{tr(' %', '%')}</span>}{' '}
              {s.time !== null && <span className="muted">{date.format(s.time)}</span>}
            </li>
          ))}
          {hits.length === 0 && <li className="muted">{tr('Sin resultados', 'No results')}</li>}
        </ul>
      )}
      <p className="muted">
        <a href="https://mansaapi.com" target="_blank" rel="noreferrer">Data by MansaAPI</a>
      </p>
    </section>
  );
}
