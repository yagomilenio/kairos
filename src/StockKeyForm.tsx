import { useState, type CSSProperties } from 'react';
import { setKey as storeKey } from './keys';
import { tr } from './i18n';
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
      {tr('Alternativa gratuita, solo con cierres diarios, semanales y mensuales y 25 peticiones al día:', 'Free alternative, with daily, weekly and monthly closes only and 25 requests a day:')}{' '}
      <a href="https://www.alphavantage.co/support/#api-key" target="_blank" rel="noopener">
        {tr('pide una clave de Alpha Vantage', 'get an Alpha Vantage key')}
      </a>
      .
      <div>
        <input
          type="password"
          placeholder={tr('Pega aquí tu clave', 'Paste your key here')}
          aria-label={tr('Clave de Alpha Vantage', 'Alpha Vantage key')}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
          }}
        />{' '}
        <button className="on" onClick={save}>{tr('Guardar clave de Alpha Vantage', 'Save Alpha Vantage key')}</button>
      </div>
      <div aria-live="polite">{saved && tr(`Clave de Alpha Vantage guardada (termina en ${saved.slice(-4)}).`, `Alpha Vantage key saved (ends in ${saved.slice(-4)}).`)}</div>
      {failed && <div role="alert">{tr('No se pudo guardar la clave en este dispositivo.', 'Could not save the key on this device.')}</div>}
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
      {tr('Precio en Favoritos, alertas y widget con', 'Price in Favourites, alerts and widget with')}{' '}
      <a href="https://eodhd.com" target="_blank" rel="noopener">
        {tr('una clave de EODHD', 'an EODHD key')}
      </a>
      . {tr('Las gráficas no la usan.', 'Charts do not use it.')}
      <div>
        <input
          type="password"
          placeholder={tr('Pega aquí tu clave', 'Paste your key here')}
          aria-label={tr('Clave de EODHD', 'EODHD key')}
          value={key}
          onChange={(e) => setKey(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') save();
          }}
        />{' '}
        <button className="on" onClick={save}>{tr('Guardar clave de EODHD', 'Save EODHD key')}</button>
      </div>
      <div aria-live="polite">{saved && tr(`Clave de EODHD guardada (termina en ${saved.slice(-4)}).`, `EODHD key saved (ends in ${saved.slice(-4)}).`)}</div>
      {failed && <div role="alert">{tr('No se pudo guardar la clave en este dispositivo.', 'Could not save the key on this device.')}</div>}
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
      <strong>{tr('Los valores de Toronto (TSX) necesitan un plan de pago de Twelve Data.', 'Toronto (TSX) stocks need a paid Twelve Data plan.')}</strong>{' '}
      {tr('La clave gratuita no los cubre.', 'The free key does not cover them.')}
      {ticker === 'FFH' && onOpen && (
        <div>
          {tr('Fairfax también cotiza fuera de bolsa en EE. UU. como FRFHF, en dólares estadounidenses, incluido en el plan gratuito.', 'Fairfax also trades over the counter in the US as FRFHF, in US dollars, included in the free plan.')}{' '}
          <button onClick={() => onOpen('US:FRFHF')}>{tr('Abrir FRFHF', 'Open FRFHF')}</button>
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
      aria-label={tr('Configurar acciones', 'Set up stocks')}
    >
      {toronto ? (
        <TorontoNotice ticker={parts.ticker} onOpen={onOpen} onAlphaSaved={onAlphaSaved} />
      ) : (
        <>
          <strong>{replace ? tr('Cambiar la clave de acciones.', 'Change the stock key.') : tr('Las acciones de EE. UU. no están configuradas.', 'US stocks are not set up.')}</strong>{' '}
          {tr('Necesitas una clave gratuita de Twelve Data:', 'You need a free Twelve Data key:')}
        </>
      )}
      <ol>
        <li>
          {tr('Crea una cuenta en', 'Create an account at')}{' '}
          <a href="https://twelvedata.com/pricing" target="_blank" rel="noopener">
            twelvedata.com
          </a>{' '}
          {toronto ? tr('(plan Grow o superior, de pago).', '(Grow plan or higher, paid).') : tr('(plan Basic, gratuito).', '(Basic plan, free).')}
        </li>
        <li>{tr('Entra en tu panel y abre la sección «API keys».', 'Go to your dashboard and open the “API keys” section.')}</li>
        <li>{tr('Copia la clave, pégala aquí y pulsa Guardar.', 'Copy the key, paste it here and press Save.')}</li>
      </ol>
      <input
        type="password"
        placeholder={tr('Pega aquí tu clave', 'Paste your key here')}
        aria-label={tr('Clave de Twelve Data', 'Twelve Data key')}
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button className="on" onClick={save}>{tr('Guardar', 'Save')}</button> {onDismiss && <button onClick={onDismiss}>{replace ? tr('Cancelar', 'Cancel') : tr('Ahora no', 'Not now')}</button>}
      {failed && <div role="alert">{tr('No se pudo guardar la clave en este dispositivo.', 'Could not save the key on this device.')}</div>}
      <div className="muted">{tr('La clave se guarda solo en este dispositivo.', 'The key is stored only on this device.')}{!toronto && tr(' El plan gratuito admite 8 peticiones por minuto y 800 al día.', ' The free plan allows 8 requests a minute and 800 a day.')}</div>
    </div>
  );
}
