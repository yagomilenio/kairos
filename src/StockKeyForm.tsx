import { useState, type CSSProperties } from 'react';
import { stockParts } from './stockSymbol';
import { TWELVE_KEY_STORAGE } from './twelvedata';

interface Props {
  onSaved: () => void;
  /** Aviso inicial: franja bajo la barra superior que se puede posponer. */
  banner?: boolean;
  onDismiss?: () => void;
  /** Ya hay una clave y se va a sustituir. */
  replace?: boolean;
  /** Valor abierto: los de Toronto piden un plan de pago. */
  symbol?: string;
  onOpen?: (symbol: string) => void;
}

const BANNER: CSSProperties = {
  padding: '8px 20px',
  borderBottom: '1px solid var(--border)',
};

export function TorontoNotice({ ticker, onOpen }: { ticker: string; onOpen?: (symbol: string) => void }) {
  return (
    <>
      <strong>Los valores de Toronto (TSX) necesitan un plan de pago de Twelve Data.</strong> La clave gratuita no los cubre.
      {ticker === 'FFH' && onOpen && (
        <div>
          Fairfax también cotiza fuera de bolsa en EE. UU. como FRFHF, en dólares estadounidenses, incluido en el plan gratuito.{' '}
          <button onClick={() => onOpen('US:FRFHF')}>Abrir FRFHF</button>
        </div>
      )}
    </>
  );
}

export function StockKeyForm({ onSaved, banner, onDismiss, replace, symbol, onOpen }: Props) {
  const parts = symbol ? stockParts(symbol) : null;
  const toronto = parts?.country === 'Canada';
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
      {toronto ? (
        <TorontoNotice ticker={parts.ticker} onOpen={onOpen} />
      ) : (
        <>
          <strong>{replace ? 'Cambiar la clave de acciones.' : 'Las acciones de EE. UU. no están configuradas.'}</strong> Necesitas una clave gratuita de
          Twelve Data:
        </>
      )}
      <ol>
        <li>
          Crea una cuenta en{' '}
          <a href="https://twelvedata.com/pricing" target="_blank" rel="noopener">
            twelvedata.com
          </a>{' '}
          {toronto ? '(plan Grow o superior, de pago).' : '(plan Basic, gratuito).'}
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
      <div className="muted">La clave se guarda solo en este dispositivo.{!toronto && ' El plan gratuito admite 8 peticiones por minuto y 800 al día.'}</div>
    </div>
  );
}
