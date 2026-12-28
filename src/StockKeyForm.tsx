import { useState } from 'react';
import { setKey as storeKey } from './keys';
import { tr } from './i18n';
import { API_TOKEN_STORAGE, apiToken } from './apiSource';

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
