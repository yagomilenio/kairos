import { Capacitor } from '@capacitor/core';
import { useId, useRef, useState } from 'react';
import { parseNumber, exact } from './format';
import { formatValue } from './columns';
import type { AlertsApi } from './useAlerts';
import { focusAfterRemove } from './focusAfterRemove';
import { canCreateAlert } from './alerts';
import { tr } from './i18n';
import { alertHint } from './alertHint';
import { checkedText } from './alertChecked';

export function AlertsPanel({ api, readOnly = false }: { api: AlertsApi; readOnly?: boolean }) {
  const [text, setText] = useState('');
  const inputId = useId();
  const level = parseNumber(text);
  const valid = canCreateAlert(level, api.price);
  const hint = alertHint(text, level, api.price);
  const mobile = useRef<HTMLDialogElement>(null);

  const submit = async () => {
    if (await api.add(level)) setText('');
  };

  return (
    <section className="alerts" aria-label={tr('Alertas de precio', 'Price alerts')}>
      <h2>{tr('Alertas', 'Alerts')}</h2>
      {readOnly ? (
        <p>{tr('Precios en USD. Para crear alertas, cambia a USD.', 'Prices in USD. Switch to USD to create alerts.')}</p>
      ) : (
      <>
      <label className="alert-label" htmlFor={inputId}>{tr('Precio de la alerta', 'Alert price')}</label>
      <div className="alert-form">
        <input
          id={inputId}
          value={text}
          inputMode="decimal"
          placeholder={api.price === null ? tr('Esperando precio…', 'Waiting for price…') : `${tr('Ahora', 'Now')} ${formatValue('price', api.price)}`}
          aria-invalid={hint?.error === true}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && valid) submit();
          }}
        />
        <button disabled={!valid} onClick={submit}>
          {tr('Crear', 'Create')}
        </button>
      </div>
      {hint && (
        <p id={`${inputId}-hint`} className={hint.error ? 'alert-hint invalid' : 'alert-hint'}>
          {hint.text}
        </p>
      )}
      </>
      )}
      <ul className="alert-list">
        {api.alerts.map((a) => (
          <li key={a.id} className={a.firedAt !== null ? 'fired' : ''}>
            <span>
              {a.dir === 'above' ? '▲' : '▼'} {a.line ? tr('Línea dibujada', 'Drawn line') : exact(a.price)}
              {a.firedAt !== null && tr(' · disparada', ' · triggered')}
              {a.firedAt === null && <small className="alert-checked">{checkedText(a)}</small>}
            </span>
            <button className="x" aria-label={a.line ? tr('Borrar aviso de línea', 'Delete line alert') : `${tr('Borrar alerta', 'Delete alert')} ${exact(a.price)}`} onClick={(e) => {
              focusAfterRemove(e.currentTarget, 'input, .alerts-mobile');
              api.remove(a.id);
            }}>
              ×
            </button>
          </li>
        ))}
      </ul>
      <button className="link alerts-mobile" onClick={() => mobile.current?.showModal()}>
        {tr('Avisos en el móvil', 'Mobile alerts')}
      </button>
      <dialog ref={mobile} className="soon" aria-labelledby="soon-title">
        <h2 id="soon-title">{tr('Avisos en el móvil', 'Mobile alerts')}</h2>
        <p>
          {Capacitor.isNativePlatform() ? 'Kairos' : tr('La app de Android', 'The Android app')}{' '}
          {tr('avisa también estando cerrada, si le das permiso de notificaciones. Comprueba los precios como mucho cada 15 minutos y Android puede retrasarlo, así que no es un aviso en tiempo real. Las acciones de Toronto avisan con la app cerrada si guardas una clave de EODHD (datos con retraso); solo con la de Alpha Vantage, únicamente con la app abierta.', 'also alerts you while closed, if you allow notifications. It checks prices at most every 15 minutes and Android may delay that, so it is not a real-time alert. Toronto stocks alert with the app closed if you save an EODHD key (delayed data); with only an Alpha Vantage key, just while the app is open.')}
        </p>
        {!Capacitor.isNativePlatform() && (
          <p>
            <a href="https://github.com/yagomilenio/kairos/releases/latest" target="_blank" rel="noreferrer">
              {tr('Descargar el APK', 'Download the APK')}
            </a>
          </p>
        )}
        <button onClick={() => mobile.current?.close()}>{tr('Cerrar', 'Close')}</button>
      </dialog>
    </section>
  );
}
