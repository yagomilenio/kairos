/** Todo el tráfico de datos sale hacia tu API (VITE_API_URL). Aquí se decide el destino y se pone el token. */
import { getKey } from './keys';

export const apiUrl = (): string => (import.meta.env?.VITE_API_URL ?? '').replace(/\/+$/, '');

/** Lo escribe cada usuario en Ajustes: metido en la build, cualquiera podría extraerlo. */
export const API_TOKEN_STORAGE = 'kairos:api:token';
export const apiToken = (): string => getKey(API_TOKEN_STORAGE);

export const relayUrl = (provider: string): string => `${apiUrl()}/relay/${provider}`;

export function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = apiToken();
  // una redirección se llevaría la cabecera a otro servidor
  return fetch(url, token ? { ...init, headers: { 'x-api-token': token }, redirect: 'error' } : init);
}

/** El navegador no deja poner cabeceras en un WebSocket: el token va como subprotocolo, fuera de la URL. */
export function apiSocket(path: string): WebSocket {
  const url = new URL(`${apiUrl()}/stream/${path}`, globalThis.location?.href ?? 'http://localhost');
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = apiToken();
  if (!token) return new WebSocket(url.href);
  return new WebSocket(url.href, ['kairos', btoa(token).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')]);
}
