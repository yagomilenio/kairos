import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { CHARTS_HASH, Home } from './Home';
import { LazyApp } from './LazyApp';
import { NativeRoot } from './NativeRoot';
import { needsOnboarding, Onboarding } from './Onboarding';

// Rutas por hash: la web es estática y así recargar no da 404.
function WebRoot() {
  const [hash, setHash] = useState(() => location.hash);
  const [onboarding, setOnboarding] = useState(needsOnboarding);

  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  if (hash !== CHARTS_HASH) return <Home />;
  return onboarding ? <Onboarding onDone={() => setOnboarding(false)} /> : <LazyApp />;
}

// La app no tiene portada web: arranca a su manera.
export function Root() {
  return Capacitor.isNativePlatform() ? <NativeRoot /> : <WebRoot />;
}
