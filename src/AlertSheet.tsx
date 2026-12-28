import { useEffect, useId, useRef, useState } from 'react';
import { canCreateAlert } from './alerts';
import { alertHint } from './alertHint';
import { axisPrice, LOCALE, parseNumber } from './format';
import { tr } from './i18n';
import { symbolLabel } from './stockSymbol';
import type { AlertsApi } from './useAlerts';

const STEPS = [-5, -1, 1, 5];

/** Sin millares, para que se pueda editar y parseNumber lo lea igual. */
const editable = (v: number): string => v.toLocaleString(LOCALE, { useGrouping: false, maximumSignificantDigits: 7 });

/** Hoja para crear una alerta. Va arriba de la pantalla: el teclado no la tapa. */
export function AlertSheet({ api, symbol, onClose }: { api: AlertsApi; symbol: string; onClose: () => void }) {
  const [initial] = useState(() => (api.price === null ? '' : editable(api.price)));
  const [text, setText] = useState(initial);
  const dialog = useRef<HTMLDialogElement>(null);
  const inputId = useId();
  const titleId = useId();
  const level = parseNumber(text);
  // El precio precargado no es una alerta: hay que cambiarlo.
  const untouched = text === initial || text === '';
  const valid = !untouched && canCreateAlert(level, api.price);
  const hint = untouched ? null : alertHint(text, level, api.price);

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
  }, []);

  const submit = async () => {
    if (!valid) return;
    await api.add(level);
    // Si no se ha podido, el aviso del motivo queda a la vista al cerrar.
    onClose();
  };

  return (
    <dialog ref={dialog} className="alert-sheet" aria-labelledby={titleId} onClose={onClose}>
      <div className="alert-sheet-head">
        <h2 id={titleId}>
          {tr('Nueva alerta', 'New alert')} · {symbolLabel(symbol)}
        </h2>
        <button className="x" aria-label={tr('Cerrar', 'Close')} onClick={onClose}>
          ×
        </button>
      </div>
      <p className="alert-sheet-now">
        {tr('Ahora', 'Now')} {api.price === null ? '—' : axisPrice(api.price)}
      </p>
      <label className="alert-label" htmlFor={inputId}>{tr('Precio de la alerta', 'Alert price')}</label>
      <input
        id={inputId}
        value={text}
        inputMode="decimal"
        aria-invalid={hint?.error === true}
        placeholder={initial}
        onFocus={() => {
          if (untouched) setText('');
        }}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit();
        }}
      />
      <div className="alert-steps">
        {STEPS.map((p) => (
          <button key={p} disabled={api.price === null} onClick={() => api.price !== null && setText(editable(api.price * (1 + p / 100)))}>
            {p > 0 ? '+' : '−'}{Math.abs(p)} %
          </button>
        ))}
      </div>
      <p className={hint?.error ? 'alert-hint invalid' : 'alert-hint'} aria-live="polite">
        {hint?.text ?? tr('Escribe un precio o usa un atajo.', 'Type a price or use a shortcut.')}
      </p>
      <button className="alert-sheet-create" disabled={!valid} onClick={() => void submit()}>
        {tr('Crear alerta', 'Create alert')}
      </button>
    </dialog>
  );
}
