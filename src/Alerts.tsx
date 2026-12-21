import { useState } from 'react';
import type { AlertsApi } from './useAlerts';

export function AlertsPanel({ api }: { api: AlertsApi }) {
  const [text, setText] = useState('');
  const level = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(level) && level > 0 && api.price !== null;

  const submit = () => {
    if (api.add(level)) setText('');
  };

  return (
    <section className="alerts" aria-label="Alertas de precio">
      <h3>Alertas</h3>
      <p className="alerts-warn">
        Solo se evalúan con esta pestaña abierta: no hay servidor que las vigile. Si la cierras, no avisarán.
      </p>
      {api.notices.map((n) => (
        <div key={n.id} className="alert-notice" role="alert">
          <span>{n.text}</span>
          <button className="x" aria-label="Cerrar aviso" onClick={() => api.dismiss(n.id)}>
            ×
          </button>
        </div>
      ))}
      <div className="alert-form">
        <input
          value={text}
          inputMode="decimal"
          placeholder={api.price === null ? 'Esperando precio…' : `Precio (ahora ${api.price})`}
          aria-label="Precio de la alerta"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valid) submit();
          }}
        />
        <button disabled={!valid} onClick={submit}>
          Crear
        </button>
      </div>
      <ul className="alert-list">
        {api.alerts.map((a) => (
          <li key={a.id} className={a.firedAt !== null ? 'fired' : ''}>
            <span>
              {a.dir === 'above' ? '▲' : '▼'} {a.price}
              {a.firedAt !== null && ' · disparada'}
            </span>
            <button className="x" aria-label={`Borrar alerta ${a.price}`} onClick={() => api.remove(a.id)}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <p className="alerts-perm">
        Para recibir notificaciones tendrás que descargar la app móvil (aún no disponible). Mientras tanto, el aviso
        aparece solo dentro de esta página.
      </p>
    </section>
  );
}
