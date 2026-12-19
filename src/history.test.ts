import { describe, expect, it } from 'vitest';
import type { Candle } from './indicators';
import { fetchDailyHistory, type BlockFetcher } from './history';

const DAY = 86_400_000;
const mk = (i: number): Candle => ({ time: i * DAY, open: i, high: i, low: i, close: i, volume: 1 });

/** Par ficticio con `total` velas diarias; respeta limit y endTime como Binance. */
function fakeApi(total: number) {
  const all = Array.from({ length: total }, (_, i) => mk(i));
  const calls: { limit: number; endTime?: number }[] = [];
  const fetchBlock: BlockFetcher = async (_s, _iv, limit, endTime) => {
    calls.push({ limit, endTime });
    const upto = endTime === undefined ? all : all.filter((c) => c.time <= endTime);
    return upto.slice(-limit);
  };
  return { fetchBlock, calls };
}

describe('fetchDailyHistory', () => {
  it('pagina hacia atrás y devuelve exactamente `days` velas contiguas', async () => {
    const { fetchBlock, calls } = fakeApi(2500);
    const out = await fetchDailyHistory('X', 2200, undefined, fetchBlock);
    expect(calls.map((c) => c.limit)).toEqual([1000, 1000, 200]);
    expect(out).toHaveLength(2200);
    expect(out[out.length - 1].time).toBe(2499 * DAY);
    for (let i = 1; i < out.length; i++) expect(out[i].time - out[i - 1].time).toBe(DAY);
  });

  it('si el par es más joven que lo pedido, devuelve todo lo que hay y para', async () => {
    const { fetchBlock, calls } = fakeApi(1200);
    const out = await fetchDailyHistory('X', 5000, undefined, fetchBlock);
    expect(out).toHaveLength(1200);
    expect(calls).toHaveLength(2);
  });

  it('con un solo bloque no pide más', async () => {
    const { fetchBlock, calls } = fakeApi(500);
    const out = await fetchDailyHistory('X', 400, undefined, fetchBlock);
    expect(out).toHaveLength(400);
    expect(calls).toHaveLength(1);
  });

  it('un par sin velas devuelve lista vacía', async () => {
    const { fetchBlock } = fakeApi(0);
    expect(await fetchDailyHistory('X', 100, undefined, fetchBlock)).toEqual([]);
  });
});
