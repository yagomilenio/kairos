import { inferDir } from './alerts';
import { exact, signedPct } from './format';
import { tr } from './i18n';

export interface AlertHint {
  error: boolean;
  text: string;
}

function problem(text: string, level: number, price: number | null): string | null {
  if (/[$€£¥]/.test(text)) return tr('Quita el símbolo de moneda.', 'Remove the currency symbol.');
  if (/\d\s+\d/.test(text)) return tr('Escribe el número sin espacios.', 'Type the number without spaces.');
  if (/\d\s*[km]$/i.test(text)) return tr('Escribe la cifra completa, sin k ni M.', 'Type the full figure, without k or M.');
  if (!Number.isFinite(level)) return tr('No es un número.', 'Not a number.');
  if (level <= 0) return tr('El precio debe ser mayor que cero.', 'The price must be greater than zero.');
  if (price === null) return tr('Esperando el precio actual.', 'Waiting for the current price.');
  if (level === price) return tr('Es el precio actual: elige otro.', 'That is the current price: pick another.');
  return null;
}

/** Lo que se enseña bajo el campo: por qué no se puede crear la alerta, o qué hará. */
export function alertHint(text: string, level: number, price: number | null): AlertHint | null {
  const t = text.trim();
  if (t === '') return null;
  const reason = problem(t, level, price);
  if (reason !== null || price === null) return { error: true, text: reason ?? '' };
  const verb = inferDir(level, price) === 'above' ? tr('sube', 'rises') : tr('baja', 'falls');
  const pct = signedPct((level / price - 1) * 100);
  return { error: false, text: `${tr('Avisará si', 'Will alert if it')} ${verb} ${tr('hasta', 'to')} ${exact(level)} (${pct})` };
}
