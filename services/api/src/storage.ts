import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Alert } from '../../../packages/contract/src/client';

export type StoredAlert = Alert & { createdAt: number };

export interface AlertState {
  devices: [string, StoredAlert[]][];
  /** Día al que corresponde `used`. */
  day: number;
  used: Record<string, number>;
  last: Record<string, { at: number; failed?: boolean }>;
}

export interface AlertStorage {
  read(): Promise<{ version: number; state: AlertState }>;
  /** Guarda solo si nadie ha escrito desde `version`; devuelve si lo hizo. */
  write(version: number, state: AlertState): Promise<boolean>;
}

export const emptyState = (): AlertState => ({ devices: [], day: 0, used: {}, last: {} });

/** Los ficheros antiguos guardaban solo la lista de dispositivos. */
export function parseState(text: string): AlertState {
  const data = JSON.parse(text) as AlertState | AlertState['devices'];
  return Array.isArray(data) ? { ...emptyState(), devices: data } : data;
}

function load(file: string): string {
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return JSON.stringify(emptyState());
    throw error;
  }
  // Un fichero dañado detiene el arranque: seguir lo sobrescribiría.
  parseState(text);
  return text;
}

/** En memoria y, si hay fichero, también en disco. Para un solo proceso. */
export function createLocalStorage(file?: string): AlertStorage {
  let text = file ? load(file) : JSON.stringify(emptyState());
  let version = 0;
  return {
    async read() {
      return { version, state: parseState(text) };
    },
    async write(expected, state) {
      if (expected !== version) return false;
      const next = JSON.stringify(state);
      if (file) {
        writeFileSync(`${file}.tmp`, next, { mode: 0o600 });
        renameSync(`${file}.tmp`, file);
      }
      text = next;
      version++;
      return true;
    },
  };
}
