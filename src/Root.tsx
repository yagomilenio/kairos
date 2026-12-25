import { Capacitor } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { CHARTS_HASH, Home } from './Home';
import { LazyApp } from './LazyApp';
import { NativeRoot } from './NativeRoot';

// Rutas por hash: la web es estática y así recargar no da 404.
function WebRoot() {
  const [hash, setHash] = useState(() => location.hash);

  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return hash === CHARTS_HASH ? <LazyApp /> : <Home />;
}

// La app no tiene portada web: arranca a su manera.
export function Root() {
  return Capacitor.isNativePlatform() ? <NativeRoot /> : <WebRoot />;
}
