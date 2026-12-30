import { expect, it, vi } from 'vitest';
import { apiQuote } from './apiSource';
import { fetchStockQuote } from './quotes';

vi.mock('./apiSource', async (original) => ({ ...(await original<typeof import('./apiSource')>()), usesApi: () => true, apiQuote: vi.fn() }));
vi.mock('./eodhd', async (original) => ({
  ...(await original<typeof import('./eodhd')>()),
  usesEodhd: () => true,
  fetchEodhdQuote: vi.fn(async () => ({ close: 11, previousClose: 10, time: 1, stale: false, pending: false })),
}));

it('con clave propia de EODHD, la cotización no sale de la API', async () => {
  expect(await fetchStockQuote('CA:FFH', '', new AbortController().signal)).toMatchObject({ price: 11, source: 'eodhd' });
  expect(apiQuote).not.toHaveBeenCalled();
});
