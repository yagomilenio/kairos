import { describe, expect, it, vi } from 'vitest';
import { accessToken, corsOrigins, createHandler, positiveInt, type HandlerOptions, type Incoming } from './http';

const base: Incoming = { method: 'GET', path: '/v1/search?q=a', remoteAddress: '10.0.0.1' };
const handler = (over: Partial<HandlerOptions> = {}) =>
  createHandler({ app: async () => Response.json({}), allow: () => true, origins: new Set(['https://web.example']), ...over });

describe('CORS', () => {
  it('solo autoriza los orígenes configurados, también en los 429', async () => {
    const ok = await handler({ allow: () => false })({ ...base, origin: 'https://web.example' });
    expect(ok.status).toBe(429);
    expect(ok.headers.get('access-control-allow-origin')).toBe('https://web.example');
    const other = await handler()({ ...base, origin: 'https://otro.example' });
    expect(other.headers.get('access-control-allow-origin')).toBeNull();
    expect(other.headers.get('vary')).toBe('Origin');
  });

  it('no admite * con claves ni orígenes mal escritos', () => {
    expect(corsOrigins({}, true).size).toBe(0);
    expect(() => corsOrigins({ CORS_ORIGINS: '*' }, true)).toThrow();
    expect(corsOrigins({ CORS_ORIGINS: '*' }, false).has('*')).toBe(true);
    expect(() => corsOrigins({ CORS_ORIGINS: 'https://a.example/' }, false)).toThrow();
    expect([...corsOrigins({ CORS_ORIGINS: 'https://a.example, https://localhost' }, true)]).toHaveLength(2);
  });
});

describe('cliente para el límite', () => {
  const forwarded = { ...base, forwardedFor: '1.1.1.1, 2.2.2.2' };

  it.each([
    [0, '10.0.0.1'],
    [1, '2.2.2.2'],
    [2, '1.1.1.1'],
    [3, '10.0.0.1'],
  ])('con %i proxies de confianza usa %s', async (proxyHops, expected) => {
    const allow = vi.fn(() => true);
    await handler({ allow, proxyHops })(forwarded);
    expect(allow).toHaveBeenCalledWith(expected);
  });
});

describe('variables numéricas', () => {
  it('respeta el 0 y rechaza lo que no sea un entero', () => {
    expect(positiveInt({ A: '0' }, 'A', 5)).toBe(0);
    expect(positiveInt({}, 'A', 5)).toBe(5);
    expect(() => positiveInt({ A: '10k' }, 'A', 5)).toThrow();
  });
});

describe('token de la API', () => {
  const token = 'a'.repeat(32);

  it('cierra todo salvo /health y el preflight', async () => {
    const app = vi.fn(async () => Response.json({}));
    const handle = handler({ app, token });
    for (const apiToken of [undefined, '', 'b'.repeat(32)]) expect((await handle({ ...base, apiToken })).status).toBe(403);
    expect((await handle({ ...base, method: 'POST', path: '/v1/devices' })).status).toBe(403);
    expect(app).not.toHaveBeenCalled();
    expect((await handle({ ...base, apiToken: token })).status).toBe(200);
    expect((await handle({ ...base, path: '/health' })).status).toBe(200);
    expect((await handle({ ...base, method: 'OPTIONS' })).status).toBe(204);
  });

  it('es obligatorio con claves o fuera de local', () => {
    expect(accessToken({}, false, '127.0.0.1')).toBeUndefined();
    expect(() => accessToken({}, true, '127.0.0.1')).toThrow();
    expect(() => accessToken({}, false, '0.0.0.0')).toThrow();
    expect(() => accessToken({ API_TOKEN: 'corto' }, false, '127.0.0.1')).toThrow();
    expect(accessToken({ API_TOKEN: token }, true, '0.0.0.0')).toBe(token);
  });
});
