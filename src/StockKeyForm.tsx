import { useState, type CSSProperties } from 'react';
import { TWELVE_KEY_STORAGE } from './twelvedata';

interface Props {
  onSaved: () => void;
  /** Aviso inicial: franja bajo la barra superior que se puede posponer. */
  banner?: boolean;
  onDismiss?: () => void;
  /** Ya hay una clave y se va a sustituir. */
  replace?: boolean;
}

const BANNER: CSSProperties = {
  padding: '8px 20px',
  borderBottom: '1px solid var(--border)',
};

export function StockKeyForm({ onSaved, banner, onDismiss, replace }: Props) {
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!key.trim()) return;
    try {
      localStorage.setItem(TWELVE_KEY_STORAGE, key.trim());
    } catch {
      setFailed(true);
      return;
    }
    onSaved();
  };
  return (
    <div
      className={banner ? undefined : 'error'}
      style={banner ? BANNER : undefined}
      role={banner ? 'dialog' : undefined}
      aria-label="Configurar acciones"
    >
      <strong>{replace ? 'Cambiar la clave de acciones.' : 'Las acciones de EE. UU. no están configuradas.'}</strong> Necesitas una clave gratuita de
      Twelve Data:
      <ol>
        <li>
          Crea una cuenta en{' '}
          <a href="https://twelvedata.com/pricing" target="_blank" rel="noopener">
            twelvedata.com
          </a>{' '}
          (plan Basic, gratuito).
        </li>
        <li>Entra en tu panel y abre la sección «API keys».</li>
        <li>Copia la clave, pégala aquí y pulsa Guardar.</li>
      </ol>
      <input
        type="password"
        aria-label="Clave de Twelve Data"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button className="on" onClick={save}>Guardar</button> {onDismiss && <button onClick={onDismiss}>{replace ? 'Cancelar' : 'Ahora no'}</button>}
      {failed && <div>No se pudo guardar la clave en este dispositivo.</div>}
      <div className="muted">La clave se guarda solo en este dispositivo. El plan gratuito admite 8 peticiones por minuto y 800 al día.</div>
    </div>
  );
}
