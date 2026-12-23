/** Aviso de actualización de la app Android: comprueba al abrir y al volver, y descarga el APK de la release. */
import { useEffect, useState } from 'react';
import { installUpdate, watchUpdates, type Update } from './update';

const DISMISSED_KEY = 'kairos.updateDismissed';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [state, setState] = useState<'idle' | 'downloading' | 'error'>('idle');

  useEffect(
    () =>
      watchUpdates((u) => {
        if (localStorage.getItem(DISMISSED_KEY) !== u.version) setUpdate(u);
      }),
    [],
  );

  if (!update) return null;

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, update.version);
    setUpdate(null);
  };

  const install = async () => {
    setState('downloading');
    try {
      await installUpdate(update);
      setState('idle');
    } catch {
      setState('error');
    }
  };

  return (
    <div className="update-banner" role="status">
      <span>
        {state === 'error'
          ? 'No se pudo descargar la actualización. Si Android te pidió permiso para instalar, dáselo y vuelve a intentarlo.'
          : `Hay una versión nueva de Kairos: ${update.version}.`}
      </span>
      <button className="on" disabled={state === 'downloading'} onClick={install}>
        {state === 'downloading' ? 'Descargando…' : 'Actualizar'}
      </button>
      <button onClick={dismiss}>Ahora no</button>
    </div>
  );
}
