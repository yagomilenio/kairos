import { Capacitor } from '@capacitor/core';
import { useRef, useState } from 'react';
import { ALPHA_KEY_STORAGE } from './alphavantage';
import { deviceLang, TEXT } from './assistantText';
import { EODHD_KEY_STORAGE } from './eodhd';
import { checkKey, cleanKey, type CheckResult, type Provider } from './keyCheck';
import { getKey, setKey } from './keys';
import { TWELVE_KEY_STORAGE } from './twelvedata';

const STORAGE: Record<Provider, string> = {
  twelvedata: TWELVE_KEY_STORAGE,
  alphavantage: ALPHA_KEY_STORAGE,
  eodhd: EODHD_KEY_STORAGE,
};

function ProviderCard({ provider, onChange }: { provider: Provider; onChange: () => void }) {
  const lang = deviceLang();
  const t = TEXT[lang];
  const p = t.providers[provider];
  const saved = getKey(STORAGE[provider]);
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<CheckResult | 'checking' | null>(null);
  const [failed, setFailed] = useState(false);
  /** Descarta la respuesta de una prueba si mientras tanto ha cambiado lo escrito. */
  const attempt = useRef(0);

  const reset = () => {
    attempt.current++;
    setResult(null);
    setFailed(false);
    setConfirming(false);
  };
  const store = (key: string) => {
    reset();
    setKey(STORAGE[provider], key).then(
      () => {
        setValue('');
        setEditing(false);
        onChange();
      },
      () => setFailed(true),
    );
  };
  const save = () => {
    if (cleanKey(value)) store(cleanKey(value));
  };
  const check = () => {
    const mine = ++attempt.current;
    setResult('checking');
    checkKey(provider, value).then((r) => {
      if (mine === attempt.current) setResult(r);
    });
  };

  return (
    <div className="settings-block" lang={lang}>
      <h4>{p.title}</h4>
      <p className="muted">
        {p.about}{' '}
        <a href={p.url} target="_blank" rel="noopener">
          {p.link}
        </a>
      </p>
      <div role="status">{saved ? p.saved(saved.slice(-4)) : t.missing}</div>
      {saved && !editing ? (
        <div className="settings-row">
          <button
            onClick={() => {
              reset();
              setEditing(true);
            }}
          >
            {t.change}
          </button>
          <button onClick={() => (confirming ? store('') : setConfirming(true))}>{confirming ? t.confirmRemove : t.remove}</button>
        </div>
      ) : (
        <>
          <ol>
            {p.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          <div className="settings-row">
            <input
              type="password"
              autoComplete="off"
              aria-label={p.field}
              value={value}
              onChange={(e) => {
                reset();
                setValue(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') save();
              }}
            />
            <button onClick={check} disabled={!value || result === 'checking'}>
              {result === 'checking' ? t.checking : t.check}
            </button>
            <button className="on" onClick={save}>
              {p.save}
            </button>
            {saved && (
              <button
                onClick={() => {
                  reset();
                  setValue('');
                  setEditing(false);
                }}
              >
                {t.cancel}
              </button>
            )}
          </div>
        </>
      )}
      <div aria-live="polite">{result && result !== 'checking' && t.results[result]}</div>
      {failed && <div role="alert">{t.saveFailed}</div>}
    </div>
  );
}

/** Una tarjeta por proveedor. EODHD solo funciona en la app de Android. */
export function DataAssistant({ onChange }: { onChange: (provider: Provider) => void }) {
  const t = TEXT[deviceLang()];
  const providers: Provider[] = ['twelvedata', 'alphavantage', ...(Capacitor.getPlatform() === 'android' ? (['eodhd'] as const) : [])];
  return (
    <>
      <h3>{t.heading}</h3>
      <p className="muted">
        {t.intro} {t.local}
      </p>
      {providers.map((provider) => (
        <ProviderCard key={provider} provider={provider} onChange={() => onChange(provider)} />
      ))}
    </>
  );
}
