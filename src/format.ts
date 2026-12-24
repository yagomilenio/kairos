/** Formato numérico único de la interfaz (es-ES). La exportación CSV no lo usa: necesita punto decimal. */
export const LOCALE = 'es-ES';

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
