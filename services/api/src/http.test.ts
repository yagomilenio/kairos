import { describe, expect, it, vi } from 'vitest';
import { corsOrigins, createHandler, positiveInt, type HandlerOptions, type Incoming } from './http';

const base: Incoming = { method: 'GET', path: '/v1/search?q=a', remoteAddress: '10.0.0.1' };
const handler = (over: Partial<HandlerOptions> = {}) =>
  createHandler({ app: async () => Response.json({}), allow: () => true, origins: new Set(['https://web.example']), ...over });

describe('CORS', () => {
  it('admite X-API-Key y la pasa a la aplicación', async () => {
    const app = async (request: Request) => new Response(request.headers.get('x-api-key'));
    const handle = createHandler({ app, allow: () => true, origins: new Set(['https://web.example']) });
    const incoming = { path: '/relay/nzxplorer/prices/AIR', remoteAddress: '1.2.3.4', origin: 'https://web.example' };
    const preflight = await handle({ ...incoming, method: 'OPTIONS' });
    expect(preflight.headers.get('access-control-allow-headers')).toContain('x-api-key');
    const response = await handle({ ...incoming, method: 'GET', apiKey: 'propia' });
    expect(await response.text()).toBe('propia');
  });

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

describe('límites sin token', () => {
  it.each([
    ['2001:db8:1:2:aaaa::1', '2001:db8:1:2::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['::ffff:10.0.0.7', '10.0.0.7'],
  ])('cuenta %s como %s', async (remoteAddress, expected) => {
    const allow = vi.fn(() => true);
    await handler({ allow })({ ...base, remoteAddress });
    expect(allow).toHaveBeenCalledWith(expected);
  });
});
