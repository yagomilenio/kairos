import { tr } from './i18n';
// fetch sin red lanza un TypeError en inglés, distinto en cada motor
const NETWORK = /failed to fetch|networkerror|load failed/i;

/** Texto de un error capturado, sea o no un Error. */
export const errMsg = (e: unknown): string => {
  if (e instanceof TypeError && NETWORK.test(e.message)) return tr('Sin conexión. Revisa tu red.', 'No connection. Check your network.');
  return e instanceof Error ? e.message : String(e);
};
