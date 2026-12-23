/** Pasa a los widgets de Android la clave de Twelve Data y la watchlist. En la web no hace nada. */
import { Capacitor, registerPlugin } from '@capacitor/core';
import { loadSettings } from './settings';
import { TWELVE_KEY_STORAGE } from './twelvedata';

interface WidgetBridge {
  sync(data: { twelveKey: string; symbols: string }): Promise<void>;
}

const bridge = registerPlugin<WidgetBridge>('WidgetBridge');

export function initWidgetSync(): void {
  if (Capacitor.getPlatform() !== 'android') return;
  const sync = () =>
    void bridge.sync({
      twelveKey: localStorage.getItem(TWELVE_KEY_STORAGE) ?? '',
      symbols: loadSettings(localStorage).watchlist.join(','),
    });
  sync();
  // al salir de la app, que es cuando se vuelven a ver los widgets
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') sync();
  });
}
