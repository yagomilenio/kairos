/** Arranque en la app: la primera vez, el asistente de bienvenida; siempre, la animación del logo antes de las gráficas. */
import { useEffect, useRef, useState } from 'react';
import { Intro } from './Intro';
import { LazyApp } from './LazyApp';
import { needsOnboarding, Onboarding } from './Onboarding';
import { playSplashSound } from './splashSound';
import { UpdateBanner } from './UpdateBanner';

// La animación de la portada dura 5,3 s: aquí va acelerada para no hacer esperar en cada arranque.
const SPEED = 2.2;
const SPLASH_MS = 2700;
const STILL_MS = 600;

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
  const [onboarding, setOnboarding] = useState(needsOnboarding);
  const [splash, setSplash] = useState(true);
  const [hideSplash] = useState(() => () => setSplash(false));

  if (onboarding) return <Onboarding onDone={() => setOnboarding(false)} />;

  return (
    <>
      <LazyApp />
      <UpdateBanner />
      {splash && <Splash onDone={hideSplash} />}
    </>
  );
}
