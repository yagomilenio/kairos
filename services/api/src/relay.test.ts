import { describe, expect, it, vi } from 'vitest';
import { createRelay, type Upstream } from './relay';

const setup = (key: string | undefined, body = '{}') => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(body));
  const upstream: Upstream = { fetch, key };
  const relay = createRelay({ binance: { fetch }, coingecko: upstream, twelvedata: upstream, alphavantage: upstream, eodhd: upstream, sparcero: { fetch } });
  return { fetch, call: (path: string, clientKey?: string) => relay(new URL(`http://localhost/relay/${path}`), clientKey) };
};

describe('relé', () => {
  it('usa la clave del usuario si la manda', async () => {
    const { fetch, call } = setup('secreta');
    await call('twelvedata/quote?symbol=AAPL&apikey=propia');
    expect(fetch.mock.calls[0][0]).toBe('https://api.twelvedata.com/quote?symbol=AAPL&apikey=propia');
  });

  it('sin clave del usuario pone la del servidor', async () => {
    const { fetch, call } = setup('secreta');
    await call('twelvedata/quote?symbol=AAPL');
    expect(fetch.mock.calls[0][0]).toBe('https://api.twelvedata.com/quote?symbol=AAPL&apikey=secreta');
  });

  it('funciona con la clave del usuario aunque el servidor no tenga', async () => {
    const { fetch, call } = setup(undefined);
    await call('twelvedata/quote?symbol=AAPL&apikey=propia');
    expect(fetch).toHaveBeenCalledOnce();
  });

  it.each(['EARNINGS', 'SPLITS'])('deja pasar %s de Alpha Vantage con la clave del usuario', async (fn) => {
    const { fetch, call } = setup('secreta');
    await call(`alphavantage/query?function=${fn}&symbol=IBM&apikey=propia`);
    expect(fetch.mock.calls[0][0]).toBe(`https://www.alphavantage.co/query?function=${fn}&symbol=IBM&apikey=propia`);
  });

  it('deja pasar el último precio de Binance', async () => {
    const { fetch, call } = setup(undefined);
    await call('binance/api/v3/ticker/price?symbol=BTCUSDT');
    expect(fetch.mock.calls[0][0]).toBe('https://data-api.binance.vision/api/v3/ticker/price?symbol=BTCUSDT');
  });

  it('no devuelve la clave aunque el proveedor la repita', async () => {
    const { call } = setup('secreta', '{"Information":"your key secreta"}');
    const res = await call('alphavantage/query?function=TIME_SERIES_DAILY&symbol=SHOP.TRT');
    expect(await res.text()).toBe('{"Information":"your key ***"}');
  });

  it.each([
    'otro/quote',
    'constructor/quote',
    'binance/api/v3/account',
    'twelvedata/earnings?symbol=AAPL',
    'twelvedata/quote?symbol=AAPL,MSFT',
    'alphavantage/query?function=OVERVIEW',
    'eodhd/real-time/AAPL.US',
  ])('rechaza %s sin llamar al proveedor', async (path) => {
    const { fetch, call } = setup('secreta');
    await expect(call(path)).rejects.toThrow();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('pasa a Sparcero la clave del usuario y no la devuelve', async () => {
    const { fetch, call } = setup(undefined, '{"error":"bad key propia"}');
    const res = await call('sparcero/cgi/candles/?isin=DE0007164600', 'propia');
    expect(fetch.mock.calls[0][0]).toBe('https://mifid.sparcero.com/api/1.0/cgi/candles/?isin=DE0007164600&api_key=propia');
    expect(await res.text()).toBe('{"error":"bad key ***"}');
  });

  it('no llama a Sparcero sin la clave del usuario', async () => {
    const { fetch, call } = setup('secreta');
    await expect(call('sparcero/cgi/candles/?isin=DE0007164600')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('ignora una clave de Sparcero puesta en la URL', async () => {
    const { fetch, call } = setup(undefined);
    await expect(call('sparcero/cgi/candles/?isin=DE0007164600&api_key=propia')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sin clave en el servidor responde not_configured', async () => {
    const { call } = setup(undefined);
    await expect(call('twelvedata/quote?symbol=AAPL')).rejects.toMatchObject({ code: 'not_configured' });
  });
});
