import { useEffect, useState } from 'react';
import { App } from './App';
import { CHARTS_HASH, Home } from './Home';

// Rutas por hash: la web es estática y así recargar no da 404.
export function Root() {
  const [hash, setHash] = useState(() => location.hash);

  useEffect(() => {
    const onChange = () => setHash(location.hash);
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  return hash === CHARTS_HASH ? <App /> : <Home />;
}
