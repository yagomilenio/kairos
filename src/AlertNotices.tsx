import { tr } from './i18n';
import type { AlertNotice } from './useAlerts';

/** Avisos de alertas disparadas, fijos sobre cualquier vista: el panel puede quedar fuera de la pantalla. */
export function AlertNotices({ notices, dismiss }: { notices: AlertNotice[]; dismiss: (id: string) => void }) {
  if (!notices.length) return null;
  return (
    <div className="alert-notices">
      {notices.map((n) => (
        <div key={n.id} className="alert-notice" role="alert">
          <span>{n.text}</span>
          <button className="x" aria-label={tr('Cerrar aviso', 'Dismiss notice')} onClick={() => dismiss(n.id)}>
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
