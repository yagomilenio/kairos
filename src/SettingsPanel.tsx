import { DataAssistant } from './DataAssistant';
import { syncAvailable } from './google-auth';
import { Legal } from './Legal';
import { usePanelFocus } from './usePanelFocus';

interface Props {
  onKeySaved: () => void;
  onAlphaSaved: () => void;
  sync: { busy: boolean; msg: string | null };
  onSync: () => void;
  signedIn: boolean;
  onSignOut: () => void;
  onClose: () => void;
}

/** Apartado de ajustes: claves de datos y cuenta de Google. */
export function SettingsPanel({ onKeySaved, onAlphaSaved, sync, onSync, signedIn, onSignOut, onClose }: Props) {
  const panelRef = usePanelFocus<HTMLElement>();
  return (
    <section className="settings" aria-label="Ajustes" ref={panelRef} tabIndex={-1}>
      <div className="settings-head">
        <h2>Ajustes</h2>
        <button onClick={onClose}>Cerrar</button>
      </div>
      <h3>Cuenta de Google</h3>
      {syncAvailable() ? (
        <div className="settings-row">
          <button onClick={onSync} disabled={sync.busy}>
            {sync.busy ? 'Sincronizando…' : signedIn ? 'Sincronizar' : 'Entrar con Google y sincronizar'}
          </button>
          {signedIn && (
            <button onClick={onSignOut} disabled={sync.busy}>
              Cerrar sesión
            </button>
          )}
          <span className="sync-msg" role="status">
            {sync.msg ?? 'Tus dibujos y ajustes, en tu Google Drive.'}
          </span>
        </div>
      ) : (
        <p className="muted">
          El acceso con Google no está configurado en esta instalación: falta <code>VITE_GOOGLE_CLIENT_ID</code>. Los pasos están en el README.
        </p>
      )}
      <DataAssistant onChange={(provider) => (provider === 'twelvedata' ? onKeySaved() : onAlphaSaved())} />
      <Legal />
    </section>
  );
}
