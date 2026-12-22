import { useState } from 'react';
import { TWELVE_KEY_STORAGE } from './twelvedata';

export function StockKeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState('');
  const save = () => {
    if (!key.trim()) return;
    try {
      localStorage.setItem(TWELVE_KEY_STORAGE, key.trim());
    } catch {
      return;
    }
    onSaved();
  };
  return (
    <div className="error">
      Para ver acciones necesitas una clave gratuita de{' '}
      <a href="https://twelvedata.com/pricing" target="_blank" rel="noopener">
        Twelve Data
      </a>
      . Se guarda solo en este navegador.{' '}
      <input
        type="password"
        aria-label="Clave de Twelve Data"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') save();
        }}
      />{' '}
      <button onClick={save}>Guardar</button>
    </div>
  );
}
