import type { components, operations } from './schema';

type Schemas = components['schemas'];
export type Provider = Schemas['Provider'];
export type SymbolMatch = Schemas['SymbolMatch'];
export type Quote = Schemas['Quote'];
export type ApiCandle = Schemas['Candle'];
export type NewAlert = Schemas['NewAlert'];
export type Alert = Schemas['Alert'];
export type ErrorCode = Schemas['Error']['code'];

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ClientOptions {
  baseUrl: string;
  token?: string;
  /** Token de acceso a la API (API_TOKEN en el servidor). */
  apiToken?: string;
  fetch?: typeof fetch;
}

type Query<K extends keyof operations> = NonNullable<operations[K]['parameters']['query']>;

export function createClient({ baseUrl, token, apiToken, fetch: fetchImpl }: ClientOptions) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const headers = new Headers(init.headers);
    if (token) headers.set('authorization', `Bearer ${token}`);
    if (apiToken) headers.set('x-api-token', apiToken);
    if (init.body) headers.set('content-type', 'application/json');
    const res = await (fetchImpl ?? fetch)(`${root}${path}`, { ...init, headers });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as Partial<Schemas['Error']> | null;
      throw new ApiError(res.status, body?.code ?? 'upstream_error', body?.message ?? `HTTP ${res.status}`);
    }
    return (res.status === 204 ? undefined : await res.json()) as T;
  }

  const qs = (query: object): string => {
    const p = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) p.set(key, String(value));
    }
    return p.toString();
  };

  return {
    health: (signal?: AbortSignal) => request<{ status: 'ok' }>('/health', { signal }),
    search: (query: Query<'searchSymbols'>, signal?: AbortSignal) =>
      request<SymbolMatch[]>(`/v1/search?${qs(query)}`, { signal }),
    quote: (query: Query<'getQuote'>, signal?: AbortSignal) => request<Quote>(`/v1/quote?${qs(query)}`, { signal }),
    candles: (query: Query<'getCandles'>, signal?: AbortSignal) =>
      request<ApiCandle[]>(`/v1/candles?${qs(query)}`, { signal }),
    registerDevice: () => request<{ token: string }>('/v1/devices', { method: 'POST' }),
    listAlerts: () => request<Alert[]>('/v1/alerts'),
    createAlert: (alert: NewAlert) => request<Alert>('/v1/alerts', { method: 'POST', body: JSON.stringify(alert) }),
    deleteAlert: (id: string) => request<void>(`/v1/alerts/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  };
}

export type KairosClient = ReturnType<typeof createClient>;
