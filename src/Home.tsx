/** Página de presentación ("/"): qué es Kairos, y Google y clave de acciones como opciones. */
import { useEffect, useRef, useState } from 'react';
import { Demo } from './Demo';
import { createDriveClient, syncWithDrive } from './drive';
import { getToken, isSignedIn, preloadGis, signIn, syncAvailable } from './google-auth';
import { Intro, useScrollEffects } from './Intro';
import { Journey } from './Journey';
import { Logo } from './Logo';
import { stockKey } from './market';
import { StockKeyForm } from './StockKeyForm';

export const CHARTS_HASH = '#/graficas';

const FEATURES = [
  ['Dibujo', 'Tendencias, niveles, Fibonacci y texto, con deshacer y rehacer.'],
  ['Alertas', 'El precio cruza tu nivel y te avisa, con la pestaña abierta.'],
  ['Screener', 'Toda tu watchlist en una tabla, con las columnas que elijas.'],
  ['Comparar', 'Dos símbolos en la misma gráfica.'],
  ['Exportar', 'Llévate el gráfico en PNG o los datos en CSV.'],
  ['Acciones', 'Las de EE. UU., con tu clave gratuita de Twelve Data.'],
] as const;

export function Home() {
  const [hasKey, setHasKey] = useState(() => stockKey() !== '');
  const [sync, setSync] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });

  const root = useRef<HTMLDivElement>(null);
  useScrollEffects(root);

  useEffect(() => {
    preloadGis();
  }, []);

  const google = async () => {
    setSync({ busy: true, msg: null });
    try {
      if (!isSignedIn()) await signIn();
      await syncWithDrive(localStorage, createDriveClient(getToken), Date.now());
      setSync({ busy: false, msg: 'Sincronizado' });
    } catch (e) {
      setSync({ busy: false, msg: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="home" ref={root}>
      <header className="home-top">
        <Logo />
        <a className="cta" href={CHARTS_HASH}>
          Abrir las gráficas
        </a>
      </header>
      <Intro />
      <Journey />
      <main>
        <section className="home-hero">
          <h1>Lee el mercado y elige tu momento.</h1>
          <p>Gráficos de velas en el navegador, con dibujo, indicadores, alertas y replay. Sin cuenta obligatoria.</p>
          <a className="cta" href={CHARTS_HASH}>
            Empezar ahora
          </a>
        </section>
        <Demo />
        <ul className="home-features">
          {FEATURES.map(([title, text]) => (
            <li key={title}>
              <h2>{title}</h2>
              <p>{text}</p>
            </li>
          ))}
        </ul>
        {(syncAvailable() || !hasKey) && (
          <section className="home-setup">
            {syncAvailable() && (
              <div className="home-option">
                <span role="status">{sync.msg ?? 'Tus dibujos y ajustes, en tu Google Drive.'}</span>
                <button className="on" onClick={google} disabled={sync.busy}>
                  {sync.busy ? 'Sincronizando…' : 'Entrar con Google'}
                </button>
              </div>
            )}
            {!hasKey && (
              <details>
                <summary className="home-option">
                  <span>Acciones de EE. UU. en la misma gráfica.</span>
                  <span>Añadir clave +</span>
                </summary>
                <StockKeyForm banner onSaved={() => setHasKey(true)} />
              </details>
            )}
          </section>
        )}
        <section className="home-end">
          <a className="cta" href={CHARTS_HASH}>
            Abrir las gráficas
          </a>
        </section>
      </main>
      <footer className="muted">Los datos y las alertas son orientativos; no son una recomendación de inversión.</footer>
    </div>
  );
}
