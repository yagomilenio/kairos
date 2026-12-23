import { useRef, useState } from 'react';
import type { AlertsApi } from './useAlerts';

export function AlertsPanel({ api, readOnly = false }: { api: AlertsApi; readOnly?: boolean }) {
  const [text, setText] = useState('');
  const level = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(level) && level > 0 && api.price !== null;
  const mobile = useRef<HTMLDialogElement>(null);

  const submit = () => {
    if (api.add(level)) setText('');
  };

  return (
    <section className="alerts" aria-label="Alertas de precio">
      <h3>Alertas</h3>
      {api.notices.map((n) => (
        <div key={n.id} className="alert-notice" role="alert">
          <span>{n.text}</span>
          <button className="x" aria-label="Cerrar aviso" onClick={() => api.dismiss(n.id)}>
            ×
          </button>
        </div>
      ))}
      {readOnly ? (
        <p>Precios en USD. Para crear alertas, cambia a USD.</p>
      ) : (
      <div className="alert-form">
        <input
          value={text}
          inputMode="decimal"
          placeholder={api.price === null ? 'Esperando precio…' : `Ahora ${api.price}`}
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
      )}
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
      <button className="link alerts-mobile" onClick={() => mobile.current?.showModal()}>
        Avisos en el móvil
      </button>
      <dialog ref={mobile} className="soon" aria-labelledby="soon-title">
        <h2 id="soon-title">Próximamente en móvil</h2>
        <p>La app móvil de Kairos, con notificaciones de tus alertas, todavía no está disponible.</p>
        <button onClick={() => mobile.current?.close()}>Cerrar</button>
      </dialog>
    </section>
  );
}
