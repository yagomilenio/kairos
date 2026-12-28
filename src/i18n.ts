export type Lang = 'es' | 'en';

export const LANG_KEY = 'kairos:lang';

/** Manda lo elegido en Ajustes; si no hay, el idioma del sistema: español o, para el resto, inglés. */
export function pickLang(stored: string | null, preferred: string): Lang {
  if (stored === 'es' || stored === 'en') return stored;
  return preferred.toLowerCase().startsWith('es') ? 'es' : 'en';
}

function detect(): Lang {
  // Sin ventana (pruebas en Node) no hay usuario al que preguntar.
  if (typeof window === 'undefined' || !window.navigator) return 'es';
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LANG_KEY);
  } catch {
    // almacenamiento bloqueado: decide el sistema
  }
  return pickLang(stored, window.navigator.language);
}

/** Fijo durante toda la sesión: cambiarlo recarga la app. */
export const lang: Lang = detect();

if (typeof document !== 'undefined' && document.documentElement) document.documentElement.lang = lang;

export const tr = (es: string, en: string): string => (lang === 'en' ? en : es);

export function setLang(next: Lang): void {
  try {
    window.localStorage.setItem(LANG_KEY, next);
  } catch {
    return; // sin guardar, la recarga volvería al idioma anterior
  }
  window.location.reload();
}
