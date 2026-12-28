/** Asistente de la primera vez: Google, mercados y claves, paso a paso. Todo se puede saltar. */
import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { ALPHA_KEY_STORAGE, alphaKey } from './alphavantage';
import { createDriveClient, syncWithDrive } from './drive';
import { EODHD_KEY_STORAGE, eodhdKey } from './eodhd';
import { errMsg } from './errMsg';
import { getToken, isSignedIn, signIn, syncAvailable } from './google-auth';
import { tr } from './i18n';
import { getKey } from './keys';
import { storageBlocked } from './storageFallback';
import { Logo } from './Logo';
import { useBackClose } from './native-back';
import { DEFAULT_SETTINGS, loadSettings, saveSettings, SETTINGS_KEY } from './settings';
import { KeyForm } from './StockKeyForm';
import { TWELVE_KEY_STORAGE } from './twelvedata';

const WELCOMED_KEY = 'kairos.welcomed';

/** En la web, quien ya tiene ajustes guardados no es nuevo. */
export function needsOnboarding(): boolean {
  if (storageBlocked) return false;
  try {
    if (localStorage.getItem(WELCOMED_KEY) !== null) return false;
    return Capacitor.isNativePlatform() || localStorage.getItem(SETTINGS_KEY) === null;
  } catch {
    return false;
  }
}

type Market = 'crypto' | 'us' | 'ca';
type Step = 'intro' | 'google' | 'markets' | 'us' | 'ca';

const MARKETS: [Market, string, string][] = [
  ['crypto', tr('Criptomonedas', 'Crypto'), tr('Binance. No necesita clave propia.', 'Binance. No key of your own needed.')],
  ['us', tr('Acciones de EE. UU.', 'US stocks'), tr('Con Twelve Data.', 'Through Twelve Data.')],
  ['ca', tr('Acciones de Canadá', 'Canadian stocks'), tr('Con Alpha Vantage.', 'Through Alpha Vantage.')],
];

const SAMPLES: Record<Exclude<Market, 'crypto'>, string> = { us: 'US:AAPL', ca: 'CA:RY' };

/** Añade una acción de cada mercado elegido. Las criptos solo se quitan si la lista sigue sin tocar. */
function applyMarkets(markets: Set<Market>) {
  const settings = loadSettings(localStorage);
  const untouched = JSON.stringify(settings.watchlist) === JSON.stringify(DEFAULT_SETTINGS.watchlist);
  const stocks = (['us', 'ca'] as const).filter((m) => markets.has(m)).map((m) => SAMPLES[m]);
  const base = !markets.has('crypto') && untouched && stocks.length > 0 ? [] : settings.watchlist;
  const watchlist = [...new Set([...base, ...stocks])];
  const symbol = watchlist.includes(settings.symbol) ? settings.symbol : (watchlist[0] ?? settings.symbol);
  saveSettings(localStorage, { ...settings, watchlist, symbol });
}

function Guide({ url, site, steps }: { url: string; site: string; steps: string[] }) {
  return (
    <>
      <ol className="guide">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <a href={url} target="_blank" rel="noreferrer">
        {tr(`Abrir ${site}`, `Open ${site}`)}
      </a>
    </>
  );
}

export function Onboarding({ onDone }: { onDone: () => void }) {
  const native = Capacitor.isNativePlatform();
  const [index, setIndex] = useState(0);
  const [markets, setMarkets] = useState(() => new Set<Market>(['crypto']));
  const [, setSaved] = useState(0);
  const [google, setGoogle] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });

  const steps: Step[] = [
    'intro',
    // Google no permite iniciar sesión así dentro de la app de Android.
    ...(!native && syncAvailable() ? (['google'] as const) : []),
    'markets',
    ...(['us', 'ca'] as const).filter((m) => markets.has(m)),
  ];
  const step = steps[index] ?? 'intro';
  const last = index === steps.length - 1;
  const refresh = () => setSaved((n) => n + 1);
  // En la web cada paso no ocupa entrada del historial: solo se intercepta el botón de Android.
  useBackClose(native && index > 0, () => setIndex((i) => i - 1));

  const toggle = (m: Market) => {
    const next = new Set(markets);
    if (!next.delete(m)) next.add(m);
    setMarkets(next);
  };

  const connectGoogle = async () => {
    setGoogle({ busy: true, msg: null });
    try {
      if (!isSignedIn()) await signIn();
      await syncWithDrive(localStorage, createDriveClient(getToken), Date.now());
      setGoogle({ busy: false, msg: tr('Sincronizado', 'Synced') });
    } catch (e) {
      setGoogle({ busy: false, msg: errMsg(e) });
    }
  };

  const finish = () => {
    applyMarkets(markets);
    try {
      localStorage.setItem(WELCOMED_KEY, '1');
    } catch {
      // Sin poder guardarlo, la bienvenida vuelve en el siguiente arranque.
    }
    onDone();
  };

  return (
    <main className="welcome">
      <Logo />
      <progress max={steps.length} value={index + 1} aria-label={tr(`Paso ${index + 1} de ${steps.length}`, `Step ${index + 1} of ${steps.length}`)} />

      {step === 'intro' && (
        <>
          <h1>{tr('Lee el mercado y elige tu momento.', 'Read the market and pick your moment.')}</h1>
          <p>{tr('En unos pasos lo dejas listo: eliges qué mercados sigues y conectas sus datos.', 'A few steps to get set up: pick your markets and connect their data.')}</p>
        </>
      )}

      {step === 'google' && (
        <>
          <h1>{tr('Guarda tu trabajo', 'Keep your work')}</h1>
          <p>{tr('Entra con Google para tener tus dibujos y ajustes en tu Google Drive. Es opcional.', 'Sign in with Google to keep your drawings and settings in your Google Drive. It is optional.')}</p>
          <button onClick={connectGoogle} disabled={google.busy}>
            {google.busy ? tr('Sincronizando…', 'Syncing…') : tr('Entrar con Google', 'Sign in with Google')}
          </button>
          <span role="status">{google.msg}</span>
        </>
      )}

      {step === 'markets' && (
        <>
          <h1>{tr('¿Qué mercados sigues?', 'Which markets do you follow?')}</h1>
          {MARKETS.map(([m, title, text]) => (
            <label key={m} className="market">
              <input type="checkbox" checked={markets.has(m)} onChange={() => toggle(m)} />
              <span>
                <strong>{title}</strong>
                <small>{text}</small>
              </span>
            </label>
          ))}
        </>
      )}

      {step === 'us' && (
        <>
          <h1>{tr('Tu clave de Twelve Data', 'Your Twelve Data key')}</h1>
          <p>{tr('El plan gratuito (Basic) da 800 consultas al día, 8 por minuto.', 'The free plan (Basic) gives 800 requests a day, 8 per minute.')}</p>
          <Guide
            url="https://twelvedata.com/pricing"
            site="Twelve Data"
            steps={[
              tr('Crea una cuenta con el plan Basic.', 'Create an account on the Basic plan.'),
              tr('Copia la clave (API key) de tu panel.', 'Copy the API key from your dashboard.'),
              tr('Pégala aquí y pulsa Guardar.', 'Paste it here and press Save.'),
            ]}
          />
          <KeyForm name="Twelve Data" storage={TWELVE_KEY_STORAGE} saved={getKey(TWELVE_KEY_STORAGE)} onSaved={refresh} />
        </>
      )}

      {step === 'ca' && (
        <>
          <h1>{tr('Tu clave de Alpha Vantage', 'Your Alpha Vantage key')}</h1>
          <p>{tr('La clave gratuita da 25 consultas al día.', 'The free key gives 25 requests a day.')}</p>
          <Guide
            url="https://www.alphavantage.co/support/#api-key"
            site="Alpha Vantage"
            steps={[
              tr('Rellena el formulario con tu correo.', 'Fill in the form with your email.'),
              tr('Copia la clave que aparece.', 'Copy the key that appears.'),
              tr('Pégala aquí y pulsa Guardar.', 'Paste it here and press Save.'),
            ]}
          />
          <KeyForm name="Alpha Vantage" storage={ALPHA_KEY_STORAGE} saved={alphaKey()} onSaved={refresh} />
          {native && (
            <>
              <p>{tr('Opcional: una clave de EODHD para las acciones de Canadá en Android.', 'Optional: an EODHD key for Canadian stocks on Android.')}</p>
              <a href="https://eodhd.com/register" target="_blank" rel="noreferrer">
                {tr('Abrir EODHD', 'Open EODHD')}
              </a>
              <KeyForm name="EODHD" storage={EODHD_KEY_STORAGE} saved={eodhdKey()} onSaved={refresh} />
            </>
          )}
        </>
      )}

      <div className="welcome-nav">
        {index > 0 && <button onClick={() => setIndex(index - 1)}>{tr('Atrás', 'Back')}</button>}
        <button className="on" onClick={last ? finish : () => setIndex(index + 1)}>
          {last ? tr('Terminar', 'Finish') : tr('Siguiente', 'Next')}
        </button>
      </div>
      <button className="welcome-skip" onClick={finish}>
        {tr('Saltar', 'Skip')}
      </button>
      <p className="muted">{tr('Puedes cambiar las claves más tarde en Ajustes. Los datos son orientativos, no una recomendación de inversión.', 'You can change keys later in Settings. Data is for guidance only, not investment advice.')}</p>
    </main>
  );
}
