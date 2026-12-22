/** Pantalla de la primera visita: Google y clave de acciones, ambos opcionales, antes de las gráficas. */
import { useEffect, useState } from 'react';
import { createDriveClient, syncWithDrive } from './drive';
import { getToken, isSignedIn, preloadGis, signIn, syncAvailable } from './google-auth';
import { stockKey } from './market';
import { StockKeyForm } from './StockKeyForm';

export const WELCOME_STORAGE = 'kairos:welcome:seen';

export function welcomePending(): boolean {
  try {
    return localStorage.getItem(WELCOME_STORAGE) === null;
  } catch {
    return false;
  }
}

export function Welcome({ onEnter }: { onEnter: () => void }) {
  const [hasKey, setHasKey] = useState(() => stockKey() !== '');
  const [sync, setSync] = useState<{ busy: boolean; msg: string | null }>({ busy: false, msg: null });

  useEffect(() => {
    preloadGis();
  }, []);

  const google = async () => {
    setSync({ busy: true, msg: null });
    try {
      if (!isSignedIn()) await signIn();
      await syncWithDrive(localStorage, createDriveClient(getToken), Date.now());
      setSync({ busy: false, msg: 'Sincronizado' });
    } catch (e) {
      setSync({ busy: false, msg: e instanceof Error ? e.message : String(e) });
    }
  };

  const enter = () => {
    try {
      localStorage.setItem(WELCOME_STORAGE, '1');
    } catch {
      /* sin almacenamiento: volverá a salir la próxima vez */
    }
    onEnter();
  };

  return (
    <main style={{ maxWidth: 640, margin: '0 auto', padding: 20, height: '100%', overflowY: 'auto' }}>
      <h1>Kairos</h1>
      {syncAvailable() && (
        <section>
          <h2>Sincronizar (opcional)</h2>
          <button onClick={google} disabled={sync.busy}>
            {sync.busy ? 'Sincronizando…' : 'Entrar con Google'}
          </button>{' '}
          {sync.msg && <span role="status">{sync.msg}</span>}
          <p className="muted">Guarda tus dibujos y ajustes en tu Google Drive.</p>
        </section>
      )}
      <section>
        <h2>Acciones de EE. UU. (opcional)</h2>
        {hasKey ? <p>Clave guardada en este navegador.</p> : <StockKeyForm banner onSaved={() => setHasKey(true)} />}
      </section>
      <p>
        <button onClick={enter} disabled={sync.busy}>
          Entrar a las gráficas
        </button>
      </p>
    </main>
  );
}
