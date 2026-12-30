/** Pasa a Android la watchlist y las alertas. En la web no hace nada. */
import { Capacitor } from '@capacitor/core';
import { activeAlerts, markFired } from './alerts';
import { apiUrl } from './apiSource';
import { drawingsKey, loadDrawings } from './drawings';
import { LANG_KEY } from './i18n';
import { deliverSymbol } from './openSymbol';
import { usesNzx } from './nzxplorer';
import { usesOanor } from './oanor';
import { usesSahmk } from './sahmk';
import { loadSettings } from './settings';
import { alertText } from './useAlerts';
import { widgetBridge as bridge } from './widgetBridge';

/** La app ha cambiado sus alertas. */
export const ALERTS_SAVED = 'kairos:alerts-saved';
/** El móvil ha disparado alertas y hay que releerlas. */
export const ALERTS_FIRED = 'kairos:alerts-fired';

/** Android en segundo plano: evalúa el worker. Si disparase la web, no habría notificación. */
export const leftToPhone = (): boolean => Capacitor.getPlatform() === 'android' && document.visibilityState === 'hidden';

export function askAlertPermission(): void {
  if (Capacitor.getPlatform() === 'android') void bridge.askNotifications();
}

/** Android no sabe consultar estas fuentes. */
const webOnly = (symbol: string): boolean => usesSahmk(symbol) || usesOanor(symbol) || usesNzx(symbol);

/** Dibujos guardados, por símbolo. */
function allDrawings(): string {
  const prefix = drawingsKey('');
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (key?.startsWith(prefix)) out[key.slice(prefix.length)] = loadDrawings(localStorage, key.slice(prefix.length));
  }
  return JSON.stringify(out);
}

async function sync(): Promise<void> {
  const { fired } = await bridge.sync({
    api: apiUrl(),
    // vacío: Android sigue el idioma del sistema
    lang: localStorage.getItem(LANG_KEY) ?? '',
    drawings: allDrawings(),
    // el widget no consulta SAHMK: sin este filtro pediría los valores saudíes a Binance
    symbols: loadSettings(localStorage).watchlist.filter((s) => !webOnly(s)).join(','),
    alerts: JSON.stringify(activeAlerts(localStorage).filter((a) => !webOnly(a.symbol)).map((a) => ({ ...a, text: alertText(a) }))),
  });
  if (markFired(localStorage, fired)) window.dispatchEvent(new Event(ALERTS_FIRED));
}

export function initWidgetSync(): void {
  if (Capacitor.getPlatform() !== 'android') return;
  // si el puente falla, se reintenta en el siguiente evento
  const run = () => void sync().catch(() => {});
  run();
  void bridge.addListener('openSymbol', (d) => deliverSymbol(d.symbol));
  window.addEventListener(ALERTS_SAVED, run);
  // al salir, para los widgets; al volver, para recoger las alertas disparadas
  document.addEventListener('visibilitychange', run);
}
