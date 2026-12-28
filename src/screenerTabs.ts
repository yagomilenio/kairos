/** Pestañas de la vista Screener (lógica pura, sin React). */
import { tr } from './i18n';

export const SCREENER_TABS = [
  ['crypto', tr('Cripto', 'Crypto')],
  ['stocks', tr('Acciones', 'Stocks')],
] as const;

export type ScreenerTab = (typeof SCREENER_TABS)[number][0];

/** Pestaña a la que lleva una tecla según el patrón de pestañas de WAI-ARIA; null si la tecla no navega. */
export function tabForKey(key: string, current: ScreenerTab): ScreenerTab | null {
  const ids = SCREENER_TABS.map(([id]) => id);
  const i = ids.indexOf(current);
  if (key === 'ArrowRight') return ids[(i + 1) % ids.length];
  if (key === 'ArrowLeft') return ids[(i - 1 + ids.length) % ids.length];
  if (key === 'Home') return ids[0];
  if (key === 'End') return ids[ids.length - 1];
  return null;
}
