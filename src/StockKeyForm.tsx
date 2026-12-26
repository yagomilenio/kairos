import { useState, type CSSProperties } from 'react';
import { setKey as storeKey } from './keys';
import { API_TOKEN_STORAGE, apiToken } from './apiSource';
import { stockParts } from './stockSymbol';
import { TWELVE_KEY_STORAGE } from './twelvedata';
import { ALPHA_KEY_STORAGE, alphaKey } from './alphavantage';
import { EODHD_KEY_STORAGE, eodhdKey } from './eodhd';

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
  onAlphaSaved?: () => void;
}

const BANNER: CSSProperties = {
  padding: '8px 20px',
  borderBottom: '1px solid var(--border)',
};

export function AlphaKeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!key.trim()) return;
    setFailed(false);
    storeKey(ALPHA_KEY_STORAGE, key.trim()).then(
      () => {
        setKey('');
        onSaved();
      },
      () => setFailed(true),
    );
  };
  const saved = alphaKey();
  return (
    <div>
      Alternativa gratuita, solo con cierres diarios, semanales y mensuales y 25 peticiones al día:{' '}
      <a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener">
        pide una clave de Alpha Vantage
      </a>
      .{' '}
      <input
        type="password"
        aria-label="Clave de Alpha Vantage"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>Guardar clave de Alpha Vantage</button>
      <div aria-live="polite">{saved && `Clave de Alpha Vantage guardada (termina en ${saved.slice(-4)}).`}</div>
      {failed && <div role="alert">No se pudo guardar la clave en este dispositivo.</div>}
    </div>
  );
}

export function EodhdKeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!key.trim()) return;
    setFailed(false);
    storeKey(EODHD_KEY_STORAGE, key.trim()).then(
      () => {
        setKey('');
        onSaved();
      },
      () => setFailed(true),
    );
  };
  const saved = eodhdKey();
  return (
    <div>
      Precio en Favoritos, alertas y widget con{' '}
      <a href="https://eodhd.com" target="_blank" rel="noopener">
        una clave de EODHD
      </a>
      . Las gráficas no la usan.{' '}
      <input
        type="password"
        aria-label="Clave de EODHD"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>Guardar clave de EODHD</button>
      <div aria-live="polite">{saved && `Clave de EODHD guardada (termina en ${saved.slice(-4)}).`}</div>
      {failed && <div role="alert">No se pudo guardar la clave en este dispositivo.</div>}
    </div>
  );
}

export function ApiTokenForm({ onSaved }: { onSaved: () => void }) {
  const [token, setToken] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!token.trim()) return;
    setFailed(false);
    storeKey(API_TOKEN_STORAGE, token.trim()).then(
      () => {
        setToken('');
        onSaved();
      },
      () => setFailed(true),
    );
  };
  const saved = apiToken();
  return (
    <div>
      El <code>API_TOKEN</code> de tu servidor:{' '}
      <input
        type="password"
        aria-label="Token de la API"
        value={token}
        onChange={(e) => setToken(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>Guardar token</button>
      <div aria-live="polite">{saved && `Token guardado (termina en ${saved.slice(-4)}).`}</div>
      {failed && <div role="alert">No se pudo guardar el token en este dispositivo.</div>}
    </div>
  );
}

export function TorontoNotice({ ticker, onOpen, onAlphaSaved }: { ticker: string; onOpen?: (symbol: string) => void; onAlphaSaved?: () => void }) {
  return (
    <>
      <strong>Los valores de Toronto (TSX) necesitan un plan de pago de Twelve Data.</strong> La clave gratuita no los cubre.
      {ticker === 'FFH' && onOpen && (
        <div>
          Fairfax también cotiza fuera de bolsa en EE. UU. como FRFHF, en dólares estadounidenses, incluido en el plan gratuito.{' '}
          <button onClick={() => onOpen('US:FRFHF')}>Abrir FRFHF</button>
        </div>
      )}
      {onAlphaSaved && <AlphaKeyForm onSaved={onAlphaSaved} />}
    </>
  );
}

export function StockKeyForm({ onSaved, banner, onDismiss, replace, symbol, onOpen, onAlphaSaved }: Props) {
  const parts = symbol ? stockParts(symbol) : null;
  const toronto = parts?.country === 'Canada';
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!key.trim()) return;
    setFailed(false);
    storeKey(TWELVE_KEY_STORAGE, key.trim()).then(onSaved, () => setFailed(true));
  };
  return (
    <div
      className={banner ? undefined : 'error'}
      style={banner ? BANNER : undefined}
      role={banner ? 'group' : undefined}
      aria-label="Configurar acciones"
    >
      {toronto ? (
        <TorontoNotice ticker={parts.ticker} onOpen={onOpen} onAlphaSaved={onAlphaSaved} />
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
      {failed && <div role="alert">No se pudo guardar la clave en este dispositivo.</div>}
      <div className="muted">La clave se guarda solo en este dispositivo.{!toronto && ' El plan gratuito admite 8 peticiones por minuto y 800 al día.'}</div>
    </div>
  );
}
