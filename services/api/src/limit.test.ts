import { describe, expect, it } from 'vitest';
import { createLimiter, limited } from './limit';

describe('límite de peticiones', () => {
  it('corta al superar el máximo, por cliente, y se renueva cada minuto', () => {
    let time = 60_000;
    const allow = createLimiter(2, () => time);
    expect([allow('a'), allow('a'), allow('a')]).toEqual([true, true, false]);
    expect(allow('b')).toBe(true);
    time += 60_000;
    expect(allow('a')).toBe(true);
  });

  it('responde 429 con Retry-After', async () => {
    const res = limited();
    expect(res.status).toBe(429);
    expect(res.headers.get('retry-after')).toBe('60');
    expect(await res.json()).toMatchObject({ code: 'quota_exceeded' });
  });
});
