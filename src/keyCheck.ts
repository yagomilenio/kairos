/**
 * «Probar» del asistente: comprueba una clave antes de guardarla, sin gastar más cupo del necesario.
 * Devuelve un resultado, no un texto: cada idioma pone el suyo.
 */
import { timeoutSignal } from './abort';
import { TWELVE_REST } from './twelvedata';
import { widgetBridge as bridge } from './widgetBridge';

export type Provider = 'twelvedata' | 'alphavantage' | 'eodhd';

export type CheckResult =
  | 'ok'
  /** El proveedor no la reconoce. */
  | 'bad'
  /** Cupo agotado: la clave puede ser buena. */
  | 'limit'
  /** No se ha podido llegar al proveedor. */
  | 'offline'
  /** El proveedor ha fallado o ha respondido algo inesperado. */
  | 'provider'
  /** Lo pegado no tiene forma de clave. */
  | 'format'
  /** El proveedor no permite comprobarla: acepta cualquiera. */
  | 'unverifiable';

/** Se suele pegar con espacios o saltos de línea alrededor. */
export const cleanKey = (raw: string): string => raw.trim();

/** Solo descarta lo que seguro no es una clave: vacío, demasiado corto, con espacios o un enlace. */
export const looksLikeKey = (key: string): boolean => key.length >= 8 && !/\s|\/\//.test(key);

function fromStatus(status: number): CheckResult {
  if (status === 200) return 'ok';
  if (status === 401) return 'bad';
  if (status === 402 || status === 429) return 'limit';
  if (status === 0) return 'offline';
  return 'provider';
}

/** `api_usage` gasta 1 de las 800 consultas diarias; los errores llegan en el cuerpo. */
async function checkTwelveData(key: string): Promise<CheckResult> {
  let res: Response;
  try {
    res = await fetch(`${TWELVE_REST}/api_usage?${new URLSearchParams({ apikey: key }).toString()}`, { signal: timeoutSignal(20_000) });
  } catch {
    return 'offline';
  }
  const body = (await res.json().catch(() => null)) as { status?: string; code?: number } | null;
  if (!body) return res.ok ? 'provider' : fromStatus(res.status);
  if (body.status === 'error') return fromStatus(body.code ?? res.status);
  return fromStatus(res.status);
}

/** EODHD no permite leer la respuesta desde la vista web: la consulta la hace Android. */
async function checkEodhd(key: string): Promise<CheckResult> {
  try {
    return fromStatus((await bridge.checkEodhdKey({ value: key })).status);
  } catch {
    return 'provider';
  }
}

export async function checkKey(provider: Provider, raw: string): Promise<CheckResult> {
  const key = cleanKey(raw);
  if (!looksLikeKey(key)) return 'format';
  if (provider === 'twelvedata') return checkTwelveData(key);
  if (provider === 'eodhd') return checkEodhd(key);
  // Alpha Vantage devuelve precios con claves inventadas: consultar gastaría cupo sin comprobar nada.
  return 'unverifiable';
}
