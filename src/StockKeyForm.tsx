import { useState } from 'react';
import { getKey, setKey as storeKey } from './keys';
import { TWELVE_KEY_STORAGE } from './twelvedata';
import { ALPHA_KEY_STORAGE, alphaKey } from './alphavantage';
import { EODHD_KEY_STORAGE, eodhdKey } from './eodhd';
import { tr } from './i18n';
import { API_TOKEN_STORAGE, apiToken } from './apiSource';

function KeyForm({ name, storage, saved, onSaved }: { name: string; storage: string; saved: string; onSaved: () => void }) {
  const [key, setKey] = useState('');
  const [failed, setFailed] = useState(false);
  const save = () => {
    if (!key.trim()) return;
    setFailed(false);
    storeKey(storage, key.trim()).then(
      () => {
        setKey('');
        onSaved();
      },
      () => setFailed(true),
    );
  };
  return (
    <div>
      <input
        type="password"
        placeholder={tr(`Clave de ${name}`, `${name} key`)}
        aria-label={tr(`Clave de ${name}`, `${name} key`)}
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>{tr(`Guardar clave de ${name}`, `Save ${name} key`)}</button>
      <div aria-live="polite">{saved && tr(`Clave guardada (termina en ${saved.slice(-4)}).`, `Key saved (ends in ${saved.slice(-4)}).`)}</div>
      {failed && <div role="alert">{tr('No se pudo guardar la clave en este dispositivo.', 'Could not save the key on this device.')}</div>}
    </div>
  );
}

/** Claves opcionales del usuario para los mercados que las piden. */
export function ProviderKeyForms({ onSaved }: { onSaved: () => void }) {
  return (
    <>
      <KeyForm name="Twelve Data" storage={TWELVE_KEY_STORAGE} saved={getKey(TWELVE_KEY_STORAGE)} onSaved={onSaved} />
      <KeyForm name="Alpha Vantage" storage={ALPHA_KEY_STORAGE} saved={alphaKey()} onSaved={onSaved} />
      <KeyForm name="EODHD" storage={EODHD_KEY_STORAGE} saved={eodhdKey()} onSaved={onSaved} />
    </>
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
      {tr('El token de tu servidor', 'Your server token')} (<code>API_TOKEN</code>):{' '}
      <input
        type="password"
        placeholder={tr('Pega aquí tu clave', 'Paste your key here')}
        aria-label={tr('Token de la API', 'API token')}
        value={token}
        onChange={(e) => setToken(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>{tr('Guardar token', 'Save token')}</button>
      <div aria-live="polite">{saved && tr(`Token guardado (termina en ${saved.slice(-4)}).`, `Token saved (ends in ${saved.slice(-4)}).`)}</div>
      {failed && <div role="alert">{tr('No se pudo guardar el token en este dispositivo.', 'Could not save the token on this device.')}</div>}
    </div>
  );
}
