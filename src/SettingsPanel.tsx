import { Capacitor } from '@capacitor/core';
import { useState } from 'react';
import { syncAvailable } from './google-auth';
import { Legal } from './Legal';
import { stockKey } from './market';
import { apiUrl } from './apiSource';
import { AlphaKeyForm, ApiTokenForm, EodhdKeyForm, StockKeyForm } from './StockKeyForm';
import { usePanelFocus } from './usePanelFocus';

interface Props {
  hasKey: boolean;
  onKeySaved: () => void;
  onAlphaSaved: () => void;
  sync: { busy: boolean; msg: string | null };
  onSync: () => void;
  signedIn: boolean;
  onSignOut: () => void;
  onClose: () => void;
}

/** Apartado de ajustes: clave de acciones y cuenta de Google. */
export function SettingsPanel({ hasKey, onKeySaved, onAlphaSaved, sync, onSync, signedIn, onSignOut, onClose }: Props) {
  const [editing, setEditing] = useState(false);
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
      <h3>Acciones de EE. UU.</h3>
      {hasKey && !editing ? (
        <div className="settings-row">
          <span role="status">Clave de Twelve Data guardada (termina en {stockKey().slice(-4)}).</span>
          <button onClick={() => setEditing(true)}>Cambiar clave</button>
        </div>
      ) : (
        <StockKeyForm
          banner
          replace={hasKey}
          onDismiss={hasKey ? () => setEditing(false) : undefined}
          onSaved={() => {
            setEditing(false);
            onKeySaved();
          }}
        />
      )}
      <h3>Acciones de Toronto (TSX)</h3>
      <div className="settings-block">
        <AlphaKeyForm onSaved={onAlphaSaved} />
        {Capacitor.getPlatform() === 'android' && <EodhdKeyForm onSaved={onAlphaSaved} />}
      </div>
      {apiUrl() && (
        <>
          <h3>Servidor propio</h3>
          <div className="settings-block">
            <ApiTokenForm onSaved={onAlphaSaved} />
          </div>
        </>
      )}
      <Legal />
    </section>
  );
}
