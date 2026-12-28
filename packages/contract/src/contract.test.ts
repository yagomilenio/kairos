import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { openapi, RELAY_PATHS } from '../../../services/api/src/openapi';
import { ROUTES } from '../../../services/api/src/relay';
import { ApiError, createClient, type KairosClient } from './client';

const spec = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8')) as typeof openapi;

/** Las rutas de relé y de streaming imitan al proveedor: el cliente tipado no las cubre. */
function declaredOperations(): Set<string> {
  return new Set(
    Object.entries(spec.paths)
      .filter(([path]) => !/^\/(relay|stream)\//.test(path))
      .flatMap(([path, methods]) => Object.keys(methods).map((method) => `${method.toUpperCase()} ${path}`)),
  );
}

const calls: [string, (c: KairosClient) => Promise<unknown>][] = [
  ['GET /health', (c) => c.health()],
  ['GET /v1/search', (c) => c.search({ q: 'ffh' })],
  ['GET /v1/quote', (c) => c.quote({ provider: 'eodhd', symbol: 'FFH.TO' })],
  ['GET /v1/candles', (c) => c.candles({ provider: 'binance', symbol: 'BTCUSDT', interval: '1d' })],
  ['POST /v1/devices', (c) => c.registerDevice()],
  ['GET /v1/alerts', (c) => c.listAlerts()],
  ['POST /v1/alerts', (c) => c.createAlert({ provider: 'binance', symbol: 'BTCUSDT', direction: 'above', price: 1 })],
  ['DELETE /v1/alerts/{id}', (c) => c.deleteAlert('abc')],
];

describe('contrato', () => {
  it('el archivo publicado es el que genera el servidor (npm run contract:generate)', () => {
    expect(spec).toEqual(JSON.parse(JSON.stringify(openapi)));
  });

  it('las rutas de relé documentadas son las que acepta el servidor', () => {
    for (const [provider, paths] of Object.entries(RELAY_PATHS)) {
      for (const path of paths) expect(ROUTES[provider as keyof typeof ROUTES].paths.test(path.replace('{ticker}', 'RY'))).toBe(true);
    }
  });

  it('el cliente cubre todas las operaciones y ninguna más', async () => {
    const seen: string[] = [];
    const client = createClient({
      baseUrl: 'http://api.test/',
      fetch: async (input, init) => {
        const path = new URL(String(input)).pathname.replace(/\/abc$/, '/{id}');
        seen.push(`${init?.method ?? 'GET'} ${path}`);
        return Response.json({});
      },
    });
    for (const [, call] of calls) await call(client);
    expect(seen).toEqual(calls.map(([name]) => name));
    expect(new Set(seen)).toEqual(declaredOperations());
  });

  it('convierte el cuerpo de error en ApiError', async () => {
    const client = createClient({
      baseUrl: 'http://api.test',
      fetch: async () => Response.json({ code: 'plan_restricted', message: 'no incluido' }, { status: 403 }),
    });
    const error = await client.quote({ provider: 'eodhd', symbol: 'FFH.TO' }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 403, code: 'plan_restricted', message: 'no incluido' });
  });
});
