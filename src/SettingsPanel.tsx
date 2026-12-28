import { syncAvailable } from './google-auth';
import { lang, setLang, tr, type Lang } from './i18n';
import { Legal } from './Legal';
import { ApiTokenForm, ProviderKeyForms } from './StockKeyForm';
import { usePanelFocus } from './usePanelFocus';

interface Props {
  onTokenSaved: () => void;
  sync: { busy: boolean; msg: string | null };
  onSync: () => void;
  signedIn: boolean;
  onSignOut: () => void;
  onClose: () => void;
}

/** Apartado de ajustes: token del servidor y cuenta de Google. */
export function SettingsPanel({ onTokenSaved, sync, onSync, signedIn, onSignOut, onClose }: Props) {
  const panelRef = usePanelFocus<HTMLElement>();
  return (
    <section className="settings" aria-label={tr('Ajustes', 'Settings')} ref={panelRef} tabIndex={-1}>
      <div className="settings-head">
        <h2>{tr('Ajustes', 'Settings')}</h2>
        <button onClick={onClose}>{tr('Cerrar', 'Close')}</button>
      </div>
      <h3>{tr('Idioma', 'Language')}</h3>
      <div className="settings-row">
        <select aria-label={tr('Idioma', 'Language')} value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
          <option value="es">Español</option>
          <option value="en">English</option>
        </select>
      </div>
      <h3>{tr('Cuenta de Google', 'Google account')}</h3>
      {syncAvailable() ? (
        <div className="settings-row">
          <button onClick={onSync} disabled={sync.busy}>
            {sync.busy ? tr('Sincronizando…', 'Syncing…') : signedIn ? tr('Sincronizar', 'Sync') : tr('Entrar con Google y sincronizar', 'Sign in with Google and sync')}
          </button>
          {signedIn && (
            <button onClick={onSignOut} disabled={sync.busy}>
              {tr('Cerrar sesión', 'Sign out')}
            </button>
          )}
          <span className="sync-msg" role="status">
            {sync.msg ?? tr('Tus dibujos y ajustes, en tu Google Drive.', 'Your drawings and settings, in your Google Drive.')}
          </span>
        </div>
      ) : (
        <p className="muted">
          {tr('La sincronización con Google Drive no está disponible en esta versión. Tus dibujos y ajustes se guardan en este dispositivo.', 'Google Drive sync is not available in this version. Your drawings and settings are saved on this device.')}
        </p>
      )}
      <h3>{tr('Servidor propio', 'Your server')}</h3>
      <div className="settings-block">
        <ApiTokenForm onSaved={onTokenSaved} />
        <ProviderKeyForms onSaved={onTokenSaved} />
      </div>
      <Legal />
    </section>
  );
}
