/** Arranque en la app: bienvenida la primera vez; después, la animación del logo y las gráficas. */
import { useEffect, useRef, useState } from 'react';
import { App } from './App';
import { Intro } from './Intro';
import { Logo } from './Logo';
import { playSplashSound } from './splashSound';

const WELCOMED_KEY = 'kairos.welcomed';
// La animación de la portada dura 5,3 s: aquí va acelerada para no hacer esperar en cada arranque.
const SPEED = 2.2;
const SPLASH_MS = 2700;
const STILL_MS = 600;

const FEATURES = [
  ['Dibujo', 'Tendencias, niveles, Fibonacci y texto.'],
  ['Alertas', 'Te avisa cuando el precio cruza tu nivel, con la app abierta.'],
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
  // Solo si ya se había visto la bienvenida al abrir: tras pulsar "Empezar" no hay animación.
  const [splash, setSplash] = useState(welcomed);
  const [hideSplash] = useState(() => () => setSplash(false));

  if (!welcomed) {
    return (
      <Welcome
        onStart={() => {
          localStorage.setItem(WELCOMED_KEY, '1');
          setWelcomed(true);
        }}
      />
    );
  }

  return (
    <>
      <App />
      {splash && <Splash onDone={hideSplash} />}
    </>
  );
}
