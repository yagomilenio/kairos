import { Capacitor } from '@capacitor/core';
import { useState, type ComponentProps, type KeyboardEvent } from 'react';
import { AfricanMarkets } from './AfricanMarkets';
import { Screener } from './Screener';
import { SCREENER_TABS, tabForKey, type ScreenerTab } from './screenerTabs';
import { Stocks } from './Stocks';
import { usePanelFocus } from './usePanelFocus';
import { tr } from './i18n';

type Props = ComponentProps<typeof Screener> & { onClose: () => void };

/**
 * Vista única del screener. Cada panel se monta al visitarlo por primera vez y después solo se
 * oculta, para no repetir las descargas al cambiar de pestaña.
 */
export function ScreenerView({ onClose, ...crypto }: Props) {
  const [tab, setTab] = useState<ScreenerTab>('crypto');
  const [visited, setVisited] = useState<readonly ScreenerTab[]>(['crypto']);
  const rootRef = usePanelFocus<HTMLElement>();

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
    <main className="screener" aria-label="Screener" ref={rootRef} tabIndex={-1}>
      <div className="screener-head">
        <button className="screener-close" onClick={onClose}>
          {tr('← Gráficas', '← Charts')}
        </button>
        <h1 className="screener-title">Screener</h1>
        <div className="screener-tabs" role="tablist" aria-label={tr('Mercado', 'Market')} onKeyDown={onKeyDown}>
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
          {visited.includes(id) &&
            (id === 'crypto' ? (
              <Screener {...crypto} />
            ) : (
              <>
                {/* la app lo tiene en el inicio; la web no tiene inicio */}
                {!Capacitor.isNativePlatform() && <AfricanMarkets />}
                <Stocks />
              </>
            ))}
        </div>
      ))}
    </main>
  );
}
