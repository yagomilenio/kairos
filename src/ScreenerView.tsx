import { useEffect, useRef, useState, type ComponentProps, type KeyboardEvent } from 'react';
import { Screener } from './Screener';
import { SCREENER_TABS, tabForKey, type ScreenerTab } from './screenerTabs';
import { Stocks } from './Stocks';

type Props = ComponentProps<typeof Screener> & { onClose: () => void };

/**
 * Vista única del screener. Cada panel se monta al visitarlo por primera vez y después solo se
 * oculta, para no repetir las descargas (Finnhub limita las peticiones) al cambiar de pestaña.
 */
export function ScreenerView({ onClose, ...crypto }: Props) {
  const [tab, setTab] = useState<ScreenerTab>('crypto');
  const [visited, setVisited] = useState<readonly ScreenerTab[]>(['crypto']);
  const rootRef = useRef<HTMLElement>(null);

  // En pantallas estrechas va debajo de la gráfica y las listas: sin esto se abre fuera de la vista.
  useEffect(() => {
    rootRef.current?.scrollIntoView({ block: 'start' });
  }, []);

  const select = (next: ScreenerTab) => {
    // Un desplegable abierto en el panel que se oculta seguiría capturando Escape.
    rootRef.current?.querySelectorAll('details[open]').forEach((d) => d.removeAttribute('open'));
    setTab(next);
    setVisited((v) => (v.includes(next) ? v : [...v, next]));
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const next = tabForKey(e.key, tab);
    if (!next) return;
    e.preventDefault();
    select(next);
    document.getElementById(`screener-tab-${next}`)?.focus();
  };

  return (
    <section className="screener" aria-label="Screener" ref={rootRef}>
      <div className="screener-head">
        <strong>Screener</strong>
        <div className="screener-tabs" role="tablist" aria-label="Mercado" onKeyDown={onKeyDown}>
          {SCREENER_TABS.map(([id, label]) => (
            <button
              key={id}
              id={`screener-tab-${id}`}
              role="tab"
              aria-selected={tab === id}
              aria-controls={`screener-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              className={tab === id ? 'on' : ''}
              onClick={() => select(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <button className="screener-close" onClick={onClose}>
          Cerrar
        </button>
      </div>
      {SCREENER_TABS.map(([id]) => (
        <div
          key={id}
          id={`screener-panel-${id}`}
          role="tabpanel"
          aria-labelledby={`screener-tab-${id}`}
          className="screener-panel"
          hidden={tab !== id}
        >
          {visited.includes(id) && (id === 'crypto' ? <Screener {...crypto} /> : <Stocks />)}
        </div>
      ))}
    </section>
  );
}
