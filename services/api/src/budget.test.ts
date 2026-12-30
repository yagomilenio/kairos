import { describe, expect, it, vi } from 'vitest';
import { createProviderFetch } from './budget';

const DAY = 86_400_000;
const upstream = (status = 200) => vi.fn<typeof fetch>(async () => Response.json({ ok: 1 }, { status }));

describe('caché y presupuesto por proveedor', () => {
  it('comparte la respuesta, también entre peticiones simultáneas, hasta que caduca', async () => {
    let time = DAY;
    const inner = upstream();
    const get = createProviderFetch({ perDay: 10, ttlMs: 1000, fetch: inner, now: () => time });
    const both = await Promise.all([get('https://p/a'), get('https://p/a')]);
    expect(await Promise.all(both.map((r) => r.json()))).toEqual([{ ok: 1 }, { ok: 1 }]);
    expect(inner).toHaveBeenCalledTimes(1);
    time += 1000;
    await get('https://p/a');
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('deja de llamar al agotar el día y se renueva al siguiente', async () => {
    let time = DAY;
    const inner = upstream();
    const get = createProviderFetch({ perDay: 1, ttlMs: 0, fetch: inner, now: () => time });
    await get('https://p/a');
    expect((await get('https://p/b')).status).toBe(429);
    expect(inner).toHaveBeenCalledTimes(1);
    time += DAY;
    expect((await get('https://p/b')).status).toBe(200);
  });

  it('separa caché y cupo por la clave que va en la cabecera', async () => {
    const inner = upstream();
    const get = createProviderFetch({ perDay: 1, ttlMs: 1000, fetch: inner });
    await get('https://p/a', { headers: { 'x-api-key': 'una' } });
    expect((await get('https://p/a', { headers: { 'x-api-key': 'otra' } })).status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(2);
    expect((await get('https://p/b', { headers: { 'x-api-key': 'una' } })).status).toBe(429);
  });

  it('no comparte caché ni cupo entre claves de cabecera', async () => {
    const inner = upstream();
    const get = createProviderFetch({ perDay: 1, ttlMs: 1000, fetch: inner });
    const as = (key: string) => get('https://p/a', { headers: { 'X-API-Key': key } });
    expect((await as('una')).status).toBe(200);
    expect((await as('otra')).status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('no repite un 403', async () => {
    const inner = upstream(403);
    const get = createProviderFetch({ perDay: 10, ttlMs: 0, fetch: inner });
    await get('https://p/a');
    expect((await get('https://p/a')).status).toBe(403);
    expect(inner).toHaveBeenCalledTimes(1);
  });

  it('no comparte caché ni cupo entre claves que van en la cabecera', async () => {
    const inner = upstream();
    const get = createProviderFetch({ perDay: 1, ttlMs: 1000, fetch: inner });
    const as = (key: string) => get('https://p/a', { headers: { 'X-API-Key': key } });
    expect((await as('una')).status).toBe(200);
    expect((await as('otra')).status).toBe(200);
    expect(inner).toHaveBeenCalledTimes(2);
  });

  it('no guarda un fallo de red', async () => {
    const inner = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error('caído')).mockResolvedValue(Response.json({}));
    const get = createProviderFetch({ perDay: 10, ttlMs: 1000, fetch: inner });
    await expect(get('https://p/a')).rejects.toThrow('caído');
    expect((await get('https://p/a')).status).toBe(200);
  });
});
