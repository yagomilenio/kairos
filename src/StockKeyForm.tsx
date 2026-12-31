import { useState } from 'react';
import { getKey, setKey as storeKey } from './keys';
import { TWELVE_KEY_STORAGE } from './twelvedata';
import { ALPHA_KEY_STORAGE, alphaKey } from './alphavantage';
import { EODHD_KEY_STORAGE, eodhdKey } from './eodhd';
import { SPARCERO_KEY_STORAGE, sparceroKey } from './sparcero';
import { INDIAN_KEY_STORAGE, indianKey } from './indianapi';
import { OANOR_KEY_STORAGE, oanorKey } from './oanor';
import { JQUANTS_KEY_STORAGE, jquantsKey, jquantsNotice } from './jquants';
import { tr } from './i18n';
import { MANSA_KEY_STORAGE, mansaKey } from './mansa';
import { SAHMK_KEY_STORAGE, sahmkKey } from './sahmk';

export function KeyForm({ name, storage, saved, onSaved }: { name: string; storage: string; saved: string; onSaved: () => void }) {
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
      <div className="muted note">{tr('EODHD: Suiza, Noruega, Australia, México, China, Corea, Taiwán, Argentina, Chile y Perú con cierre diario y un año de histórico en el plan gratuito.', 'EODHD: Switzerland, Norway, Australia, Mexico, China, South Korea, Taiwan, Argentina, Chile and Peru with daily closes and one year of history on the free plan.')}</div>
      <KeyForm name="MansaAPI" storage={MANSA_KEY_STORAGE} saved={mansaKey()} onSaved={onSaved} />
      <KeyForm name="SAHMK" storage={SAHMK_KEY_STORAGE} saved={sahmkKey()} onSaved={onSaved} />
      <KeyForm name="Sparcero" storage={SPARCERO_KEY_STORAGE} saved={sparceroKey()} onSaved={onSaved} />
      <KeyForm name="IndianAPI" storage={INDIAN_KEY_STORAGE} saved={indianKey()} onSaved={onSaved} />
      <KeyForm name="oanor" storage={OANOR_KEY_STORAGE} saved={oanorKey()} onSaved={onSaved} />
      <KeyForm name="J-Quants" storage={JQUANTS_KEY_STORAGE} saved={jquantsKey()} onSaved={onSaved} />
      <div className="muted note">{`${tr('Japón', 'Japan')}: ${jquantsNotice()}`}</div>
    </>
  );
}
