import { lang, type Lang } from './i18n';

/** Formato numérico único de la interfaz, según el idioma. La exportación CSV no lo usa: necesita punto decimal. */
export const LOCALE = lang === 'en' ? 'en-GB' : 'es-ES';

const cache = new Map<string, Intl.NumberFormat>();

function formatter(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(options);
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, options);
    cache.set(key, f);
  }
  return f;
}

/** Número con decimales fijos. */
export function fixed(v: number, decimals: number): string {
  return formatter({ minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(v);
}

/** Signo de un valor tal como se enseña: 0 si con esos decimales se queda en cero. */
export function shownSign(v: number, decimals = 2): -1 | 0 | 1 {
  if (Math.abs(v) < 0.5 / 10 ** decimals) return 0;
  return v > 0 ? 1 : -1;
}

/** Porcentaje con signo; lo que redondea a cero sale sin él. */
export function signedPct(v: number, decimals = 2): string {
  const sign = shownSign(v, decimals);
  return `${sign > 0 ? '+' : ''}${fixed(sign === 0 ? 0 : v, decimals)}%`;
}

/** Clase CSS de color de una variación; vacía si se enseña como cero. */
export function toneClass(v: number, decimals = 2): 'pos' | 'neg' | '' {
  const sign = shownSign(v, decimals);
  return sign > 0 ? 'pos' : sign < 0 ? 'neg' : '';
}

/** Número con cifras significativas fijas. */
export function significant(v: number, digits: number): string {
  return formatter({ minimumSignificantDigits: digits, maximumSignificantDigits: digits }).format(v);
}

/** Etiquetas del eje de precios: también formatea volúmenes e indicadores, que comparten formateador. */
export function axisPrice(v: number): string {
  const a = Math.abs(v);
  if (a >= 1e9) return `${fixed(v / 1e9, 2)}B`;
  if (a >= 1e6) return `${fixed(v / 1e6, 2)}M`;
  if (a >= 1 || a === 0) return fixed(v, 2);
  return formatter({ minimumSignificantDigits: 2, maximumSignificantDigits: 4 }).format(v);
}

/** Precio tal cual, sin redondear a un número fijo de decimales. */
export function exact(v: number): string {
  return formatter({ maximumSignificantDigits: 12 }).format(v);
}

/**
 * Lee lo que escribe el usuario con la convención de su idioma: «50.000,5» en español, «50,000.5» en inglés.
 * El separador de millares solo lo es si agrupa de tres en tres. Devuelve NaN si no es un número.
 */
export function parseNumber(text: string, language: Lang = lang): number {
  const t = text.trim();
  if (t === '') return NaN;
  const grouped = (language === 'en' ? /^-?[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/ : /^-?[1-9]\d{0,2}(\.\d{3})+(,\d*)?$/).test(t);
  return Number((grouped ? t.replaceAll(language === 'en' ? ',' : '.', '') : t).replace(',', '.'));
}
