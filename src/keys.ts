/**
 * Claves de las fuentes de acciones. En Android viven en la carpeta que Auto Backup excluye,
 * con una copia en memoria para leerlas sin esperar. En la web, en localStorage.
 */
import { Capacitor } from '@capacitor/core';
import { resetAlertPolls } from './quota';
import { widgetBridge as bridge } from './widgetBridge';

const memory = new Map<string, string>();
const isAndroid = () => Capacitor.getPlatform() === 'android';

export function getKey(name: string): string {
  try {
    return memory.get(name) ?? localStorage.getItem(name) ?? '';
  } catch {
    return '';
  }
}

export async function setKey(name: string, value: string): Promise<void> {
  const changed = value !== getKey(name);
  if (!isAndroid()) {
    localStorage.setItem(name, value);
  } else {
    await bridge.saveKey({ name, value });
    memory.set(name, value);
    localStorage.removeItem(name);
  }
  if (changed) resetAlertPolls(localStorage);
}

/** Carga las claves antes de pintar y saca de localStorage las de versiones anteriores. */
export async function initKeys(names: string[]): Promise<void> {
  if (!isAndroid()) return;
  // si el puente falla se sigue con lo que haya en localStorage; se reintenta al volver a abrir
  const saved: Record<string, string> = await bridge.loadKeys().catch(() => ({}));
  for (const name of names) {
    const old = localStorage.getItem(name);
    // si queda una en localStorage, no llegó a moverse o es la más reciente
    if (old) await setKey(name, old).catch(() => {});
    else if (saved[name]) memory.set(name, saved[name]);
  }
}
