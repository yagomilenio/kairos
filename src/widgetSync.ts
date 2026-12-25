/** Pasa a Android la watchlist y las alertas. En la web no hace nada. */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { activeAlerts, markFired } from './alerts';
import { deliverSymbol } from './openSymbol';
import { loadSettings } from './settings';
import { alertText } from './useAlerts';

interface WidgetBridge {
  sync(data: { symbols: string; alerts: string }): Promise<{ fired: Record<string, number> }>;
  askNotifications(): Promise<void>;
  addListener(event: 'openSymbol', listener: (data: { symbol?: string }) => void): Promise<unknown>;
}

const bridge = registerPlugin<WidgetBridge>('WidgetBridge');

/** La app ha cambiado sus alertas. */
export const ALERTS_SAVED = 'kairos:alerts-saved';
/** El móvil ha disparado alertas y hay que releerlas. */
export const ALERTS_FIRED = 'kairos:alerts-fired';

export function askAlertPermission(): void {
  if (Capacitor.getPlatform() === 'android') void bridge.askNotifications();
}

async function sync(): Promise<void> {
  const { fired } = await bridge.sync({
    symbols: loadSettings(localStorage).watchlist.join(','),
    alerts: JSON.stringify(activeAlerts(localStorage).map((a) => ({ ...a, text: alertText(a) }))),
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
