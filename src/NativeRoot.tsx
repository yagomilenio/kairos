/** Arranque en la app: la primera vez, bienvenida y clave de acciones; siempre, la animación del logo antes de las gráficas. */
import { useEffect, useRef, useState } from 'react';
import { Intro } from './Intro';
import { LazyApp } from './LazyApp';
import { Logo } from './Logo';
import { playSplashSound } from './splashSound';
import { StockKeyForm } from './StockKeyForm';
import { UpdateBanner } from './UpdateBanner';

const WELCOMED_KEY = 'kairos.welcomed';
// La animación de la portada dura 5,3 s: aquí va acelerada para no hacer esperar en cada arranque.
const SPEED = 2.2;
const SPLASH_MS = 2700;
const STILL_MS = 600;

const FEATURES = [
  ['Dibujo', 'Tendencias, niveles, Fibonacci y texto.'],
  ['Alertas', 'Te avisa cuando el precio alcanza o cruza tu nivel.'],
  ['Screener', 'Toda tu watchlist en una tabla.'],
  ['Widgets', 'Tus precios en la pantalla de inicio.'],
] as const;

function Welcome({ onStart }: { onStart: () => void }) {
  return (
    <main className="welcome">
      <Logo />
      <h1>Lee el mercado y elige tu momento.</h1>
      <ul>
        {FEATURES.map(([title, text]) => (
          <li key={title}>
            <h2>{title}</h2>
            <p>{text}</p>
          </li>
        ))}
      </ul>
      <p className="muted">Los datos y las alertas son orientativos; no son una recomendación de inversión.</p>
      <button className="on" onClick={onStart}>
        Empezar
      </button>
    </main>
  );
}

/** Segundo paso de la bienvenida: la clave es opcional y se puede poner después en Ajustes. */
function KeyStep({ onDone }: { onDone: () => void }) {
  return (
    <main className="welcome">
      <Logo />
      <h1>¿Quieres seguir acciones?</h1>
      <StockKeyForm banner onSaved={onDone} onDismiss={onDone} />
      <p className="muted">Puedes añadirla o cambiarla más tarde en Ajustes.</p>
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
