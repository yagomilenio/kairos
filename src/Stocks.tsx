import { useEffect, useState } from 'react';
import { mapPool } from './screener';
import { DEFAULT_STOCKS, fetchStock, KEY_STORAGE, sortStocks, type StockKey, type StockRow } from './stocks';

const fmt = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('es-ES', { notation: 'compact', maximumFractionDigits: 2 });

const COLUMNS: readonly (readonly [StockKey, string])[] = [
  ['symbol', 'Símbolo'],
  ['name', 'Nombre'],
  ['price', 'Precio (USD)'],
  ['changePct', 'Cambio %'],
  ['marketCap', 'Cap. de mercado'],
  ['pe', 'P/E'],
  ['eps', 'BPA TTM'],
  ['sector', 'Sector'],
  ['rating', 'Analistas'],
];

function cell(key: StockKey, v: string | number | null): string {
  if (v === null) return '—';
  if (typeof v === 'string') return v;
  return key === 'marketCap' ? compact.format(v) : fmt.format(v);
}

export function Stocks({ onClose }: { onClose: () => void }) {
  const [key, setKey] = useState(() => localStorage.getItem(KEY_STORAGE) ?? '');
  const [draft, setDraft] = useState(key);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [sort, setSort] = useState<{ key: StockKey; dir: 'asc' | 'desc' }>({ key: 'marketCap', dir: 'desc' });

  useEffect(() => {
    setRows([]);
    setError(null);
    if (!key) return;
    const ac = new AbortController();
    // De dos en dos: cada símbolo son 4 peticiones y el plan gratuito admite 60 por minuto.
    void mapPool(DEFAULT_STOCKS, 2, async (symbol) => {
      try {
        const row = await fetchStock(symbol, key, ac.signal);
        if (!ac.signal.aborted) setRows((r) => [...r, row]);
      } catch (e) {
        if (!ac.signal.aborted) setError(e instanceof Error ? e.message : String(e));
      }
    });
    return () => ac.abort();
  }, [key, tick]);

  const save = () => {
    const next = draft.trim();
    localStorage.setItem(KEY_STORAGE, next);
    setKey(next);
    setTick((t) => t + 1);
  };

  return (
    <section className="screener" aria-label="Acciones">
      <div className="screener-head">
        <strong>Acciones EE. UU.</strong>
        <input
          type="password"
          aria-label="Clave de Finnhub"
          placeholder="Tu clave de Finnhub"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        <button onClick={save}>Guardar y cargar</button>
        <button onClick={onClose}>Cerrar</button>
        <span className="muted note">Datos de Finnhub, uso personal. La clave se guarda solo en este navegador.</span>
      </div>
      {error && (
        <div className="err" style={{ padding: '0 10px 6px' }}>
          {error}
        </div>
      )}
      <div className="screener-scroll">
        <table>
          <thead>
            <tr>
              {COLUMNS.map(([k, label]) => (
                <th key={k} aria-sort={sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                  <button onClick={() => setSort({ key: k, dir: sort.key === k && sort.dir === 'desc' ? 'asc' : 'desc' })}>{label}</button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sortStocks(rows, sort.key, sort.dir).map((row) => (
              <tr key={row.symbol}>
                {COLUMNS.map(([k]) => (
                  <td key={k}>{cell(k, row[k])}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
