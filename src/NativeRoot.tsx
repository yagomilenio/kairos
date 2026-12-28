import { tr } from './i18n';
/** Arranque en la app: la primera vez, bienvenida y clave de acciones; siempre, la animación del logo antes de las gráficas. */
import { useEffect, useRef, useState } from 'react';
import { Intro } from './Intro';
import { LazyApp } from './LazyApp';
import { Logo } from './Logo';
import { playSplashSound } from './splashSound';
import { ApiTokenForm } from './StockKeyForm';
import { UpdateBanner } from './UpdateBanner';

const WELCOMED_KEY = 'kairos.welcomed';
// La animación de la portada dura 5,3 s: aquí va acelerada para no hacer esperar en cada arranque.
const SPEED = 2.2;
const SPLASH_MS = 2700;
const STILL_MS = 600;

const FEATURES = [
  [tr('Dibujo', 'Drawing'), tr('Tendencias, niveles, Fibonacci y texto.', 'Trend lines, levels, Fibonacci and text.')],
  [tr('Alertas', 'Alerts'), tr('Te avisa cuando el precio alcanza o cruza tu nivel.', 'Tells you when the price reaches or crosses your level.')],
  ['Screener', tr('Toda tu watchlist en una tabla.', 'Your whole watchlist in one table.')],
  ['Widgets', tr('Tus precios en la pantalla de inicio.', 'Your prices on the home screen.')],
] as const;

function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <main className="welcome">
      <Logo />
      <h1>{tr('Lee el mercado y elige tu momento.', 'Read the market and pick your moment.')}</h1>
      <ul>
        {FEATURES.map(([title, text]) => (
          <li key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </li>
        ))}
      </ul>
      <p className="muted">{tr('Los datos y las alertas son orientativos; no son una recomendación de inversión.', 'Data and alerts are for guidance only; they are not investment advice.')}</p>
      <button className="on" onClick={onStart}>
        {tr('Empezar', 'Get started')}
      </button>
    </main>
  );
}

/** Segundo paso de la bienvenida: el token se puede poner después en Ajustes. */
function KeyStep({ onDone }: { onDone: () => void }) {
  return (
    <main className="welcome">
      <Logo />
      <h1>{tr('¿Quieres seguir acciones?', 'Want to follow stocks?')}</h1>
      <ApiTokenForm onSaved={onDone} />
      <button onClick={onDone}>{tr('Ahora no', 'Not now')}</button>
      <p className="muted">{tr('Puedes añadirlo o cambiarlo más tarde en Ajustes.', 'You can add or change it later in Settings.')}</p>
    </main>
  );
}

function Splash({ onDone }: { onDone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const a of ref.current?.getAnimations({ subtree: true }) ?? []) a.playbackRate = SPEED;
    const stopSound = still ? undefined : playSplashSound();
    const id = setTimeout(onDone, still ? STILL_MS : SPLASH_MS);
    return () => {
      clearTimeout(id);
      stopSound?.();
    };
  }, [onDone]);

  return (
    <div className="splash" ref={ref} onClick={onDone}>
      <Intro />
    </div>
  );
}

export function NativeRoot() {
  const [welcomed, setWelcomed] = useState(() => localStorage.getItem(WELCOMED_KEY) !== null);
  const [askKey, setAskKey] = useState(false);
  const [splash, setSplash] = useState(true);
  const [hideSplash] = useState(() => () => setSplash(false));

  if (!welcomed) {
    if (askKey) {
      return (
        <KeyStep
          onDone={() => {
            try {
              localStorage.setItem(WELCOMED_KEY, '1');
            } catch {
              // Sin poder guardarlo, la bienvenida vuelve en el siguiente arranque.
            }
            setWelcomed(true);
          }}
        />
      );
    }
    return <Welcome onStart={() => setAskKey(true)} />;
  }

  return (
    <>
      <LazyApp />
      <UpdateBanner />
      {splash && <Splash onDone={hideSplash} />}
    </>
  );
}
