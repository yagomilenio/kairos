/** Todo el tráfico de datos sale hacia tu API (VITE_API_URL). Aquí se decide el destino. */
export const apiUrl = (): string => (import.meta.env?.VITE_API_URL ?? '').replace(/\/+$/, '');

export const relayUrl = (provider: string): string => `${apiUrl()}/relay/${provider}`;

export function apiFetch(url: string, init: RequestInit = {}): Promise<Response> {
  return fetch(url, init);
}

export function apiSocket(path: string): WebSocket {
  const url = new URL(`${apiUrl()}/stream/${path}`, globalThis.location?.href ?? 'http://localhost');
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return new WebSocket(url.href);
}
