import { Capacitor } from '@capacitor/core';
import { useId, useRef, useState } from 'react';
import { parseNumber, exact } from './format';
import type { AlertsApi } from './useAlerts';
import { focusAfterRemove } from './focusAfterRemove';
import { canCreateAlert } from './alerts';

export function AlertsPanel({ api, readOnly = false }: { api: AlertsApi; readOnly?: boolean }) {
  const [text, setText] = useState('');
  const inputId = useId();
  const level = parseNumber(text);
  const valid = canCreateAlert(level, api.price);
  const mobile = useRef<HTMLDialogElement>(null);

  const submit = () => {
    if (api.add(level)) setText('');
  };

  return (
    <section className="alerts" aria-label="Alertas de precio">
      <h2>Alertas</h2>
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
      <>
      <label className="alert-label" htmlFor={inputId}>Precio de la alerta</label>
      <div className="alert-form">
        <input
          id={inputId}
          value={text}
          inputMode="decimal"
          placeholder={api.price === null ? 'Esperando precio…' : `Ahora ${exact(api.price)}`}
          aria-invalid={text.trim() !== '' && !(Number.isFinite(level) && level > 0)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valid) submit();
          }}
        />
        <button disabled={!valid} onClick={submit}>
          Crear
        </button>
      </div>
      </>
      )}
      <ul className="alert-list">
        {api.alerts.map((a) => (
          <li key={a.id} className={a.firedAt !== null ? 'fired' : ''}>
            <span>
              {a.dir === 'above' ? '▲' : '▼'} {exact(a.price)}
              {a.firedAt !== null && ' · disparada'}
            </span>
            <button className="x" aria-label={`Borrar alerta ${exact(a.price)}`} onClick={(e) => {
              focusAfterRemove(e.currentTarget, 'input, .alerts-mobile');
              api.remove(a.id);
            }}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <button className="link alerts-mobile" onClick={() => mobile.current?.showModal()}>
        Avisos en el móvil
      </button>
      <dialog ref={mobile} className="soon" aria-labelledby="soon-title">
        <h2 id="soon-title">Avisos en el móvil</h2>
        <p>
          {Capacitor.isNativePlatform() ? 'Kairos' : 'La app de Android'} avisa también estando cerrada, si le das permiso de notificaciones. Comprueba los precios
          como mucho cada 15 minutos y Android puede retrasarlo, así que no es un aviso en tiempo real. Las acciones de
          Toronto avisan con la app cerrada si guardas una clave de EODHD (datos con retraso); solo con la de Alpha
          Vantage, únicamente con la app abierta.
        </p>
        {!Capacitor.isNativePlatform() && (
          <p>
            <a href="https://github.com/yagomilenio/kairos/releases/latest" target="_blank" rel="noreferrer">
              Descargar el APK
            </a>
          </p>
        )}
        <button onClick={() => mobile.current?.close()}>Cerrar</button>
      </dialog>
    </section>
  );
}
