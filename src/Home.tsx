/** Página de presentación ("/"): qué es Kairos, y Google como opción. */
import { useEffect, useRef, useState } from 'react';
import { Demo } from './Demo';
import { createDriveClient, DriveError, syncWithDrive } from './drive';
import { getToken, invalidateToken, isSignedIn, preloadGis, signIn, syncAvailable } from './google-auth';
import { Intro, useScrollEffects } from './Intro';
import { Journey } from './Journey';
import { Logo } from './Logo';
import { errMsg } from './errMsg';
import { tr } from './i18n';

export const CHARTS_HASH = '#/graficas';

const FEATURES = [
  [tr('Dibujo', 'Drawing'), tr('Tendencias, niveles, Fibonacci y texto, con deshacer y rehacer.', 'Trend lines, levels, Fibonacci and text, with undo and redo.')],
  [tr('Alertas', 'Alerts'), tr('El precio alcanza o cruza tu nivel y te avisa, con la pestaña abierta.', 'Price reaches or crosses your level and you get notified, with the tab open.')],
  ['Screener', tr('Toda tu watchlist en una tabla, con las columnas que elijas.', 'Your whole watchlist in one table, with the columns you choose.')],
  [tr('Exportar', 'Export'), tr('Llévate el gráfico en PNG o los datos en CSV.', 'Take the chart as PNG or the data as CSV.')],
  [tr('Acciones', 'Stocks'), tr('EE. UU. con tu clave gratuita de Twelve Data; Toronto, con la de Alpha Vantage.', 'US with your free Twelve Data key; Toronto with your Alpha Vantage key.')],
] as const;

export function Home() {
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
      setSync({ busy: false, msg: tr('Sincronizado', 'Synced') });
    } catch (e) {
      if (e instanceof DriveError && e.status === 401) {
        invalidateToken();
        setSync({ busy: false, msg: tr('La sesión de Google ha caducado. Pulsa de nuevo para volver a entrar.', 'Your Google session has expired. Sign in again to continue.') });
        return;
      }
      setSync({ busy: false, msg: errMsg(e) });
    }
  };

  return (
    <div className="home" ref={root}>
      <header className="home-top">
        <Logo />
        <a className="cta" href={CHARTS_HASH}>
          {tr('Abrir las gráficas', 'Open the charts')}
        </a>
      </header>
      <Intro />
      <Journey />
      <main>
        <section className="home-hero">
          <h1>{tr('Lee el mercado y elige tu momento.', 'Read the market and pick your moment.')}</h1>
          <p>{tr('Gráficos de velas en el navegador, con dibujo, indicadores, alertas y replay. Sin cuenta obligatoria.', 'Candlestick charts in the browser, with drawing, indicators, alerts and replay. No account required.')}</p>
          <a className="cta" href={CHARTS_HASH}>
            {tr('Empezar ahora', 'Start now')}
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
        {syncAvailable() && (
          <section className="home-setup">
            <div className="home-option">
              <span role="status">{sync.msg ?? tr('Tus dibujos y ajustes, en tu Google Drive.', 'Your drawings and settings, in your Google Drive.')}</span>
              <button className="on" onClick={google} disabled={sync.busy}>
                {sync.busy ? tr('Sincronizando…', 'Syncing…') : tr('Entrar con Google', 'Sign in with Google')}
              </button>
            </div>
          </section>
        )}
        <section className="home-end">
          <a className="cta" href={CHARTS_HASH}>
            {tr('Abrir las gráficas', 'Open the charts')}
          </a>
        </section>
      </main>
      <footer className="muted">
        {tr('Los datos y las alertas son orientativos; no son una recomendación de inversión.', 'Data and alerts are indicative only, not investment advice.')}{' '}
        <a href="./privacidad.html">{tr('Privacidad', 'Privacy')}</a> · <a href="./terminos.html">{tr('Condiciones', 'Terms')}</a>
      </footer>
    </div>
  );
}
