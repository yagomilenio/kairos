import { useEffect, useState } from 'react';
import { App } from './App';
import { CHARTS_HASH, Home } from './Home';

// Rutas por hash: la web es estática y así recargar no da 404.
export function Root() {
  const [hash, setHash] = useState(() => location.hash);
  const [sawHome, setSawHome] = useState(() => location.hash !== CHARTS_HASH);

  useEffect(() => {
    const onChange = () => {
      setHash(location.hash);
      if (location.hash !== CHARTS_HASH) setSawHome(true);
    };
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);

  // Quien viene de la presentación ya ha visto la opción de la clave.
  return hash === CHARTS_HASH ? <App hideKeyNotice={sawHome} /> : <Home />;
}
