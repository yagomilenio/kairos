import { tr } from './i18n';
/** Aviso de actualización de la app Android: comprueba al abrir y al volver, y descarga el APK de la release. */
import { useEffect, useState } from 'react';
import { cancelUpdate, installUpdate, watchUpdates, type Update } from './update';

const DISMISSED_KEY = 'kairos.updateDismissed';

export function UpdateBanner() {
  const [update, setUpdate] = useState<Update | null>(null);
  const [state, setState] = useState<'idle' | 'downloading' | 'permission' | 'error'>('idle');

  useEffect(
    () =>
      watchUpdates((u) => {
        if (localStorage.getItem(DISMISSED_KEY) !== u.version) setUpdate(u);
      }),
    [],
  );

  if (!update) return null;

  const dismiss = () => {
    if (state === 'downloading') cancelUpdate().catch(() => {});
    try {
      localStorage.setItem(DISMISSED_KEY, update.version);
    } catch {
      // Sin poder guardarlo, el aviso vuelve en el siguiente arranque.
    }
    setUpdate(null);
  };

  const install = async () => {
    setState('downloading');
    try {
      await installUpdate(update);
      setState('idle');
    } catch (e) {
      const { code } = e as { code?: string };
      setState(code === 'CANCELLED' ? 'idle' : code === 'PERMISSION' ? 'permission' : 'error');
    }
  };

  return (
    <div className="update-banner" role="status">
      <span>
        {state === 'permission'
          ? tr('Permite que Kairos instale aplicaciones en los ajustes de Android y pulsa Actualizar otra vez.', 'Allow Kairos to install apps in Android settings, then tap Update again.')
          : state === 'error'
            ? tr('No se pudo descargar la actualización. Vuelve a intentarlo.', 'Could not download the update. Try again.')
            : tr(`Hay una versión nueva de Kairos: ${update.version}.`, `A new version of Kairos is available: ${update.version}.`)}
      </span>
      <button className="on" disabled={state === 'downloading'} onClick={install}>
        {state === 'downloading' ? tr('Descargando…', 'Downloading…') : tr('Actualizar', 'Update')}
      </button>
      <button onClick={dismiss}>{state === 'downloading' ? tr('Cancelar', 'Cancel') : tr('Ahora no', 'Not now')}</button>
    </div>
  );
}
