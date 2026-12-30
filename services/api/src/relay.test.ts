import { describe, expect, it, vi } from 'vitest';
import { createRelay, type Upstream } from './relay';

const setup = (key: string | undefined, body = '{}') => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => new Response(body));
  const upstream: Upstream = { fetch, key };
  const relay = createRelay({ binance: { fetch }, coingecko: upstream, twelvedata: upstream, alphavantage: upstream, eodhd: upstream, mansa: { fetch }, sahmk: upstream, sparcero: { fetch }, indianapi: { fetch }, oanor: upstream, jquants: upstream, nzxplorer: { fetch } });
  return { fetch, call: (path: string, key?: string) => relay(new URL(`http://localhost/relay/${path}`), key, key) };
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

  it('manda la clave de SAHMK en la cabecera, no en la URL', async () => {
    const { fetch, call } = setup(undefined);
    await call('sahmk/quote/2222/', 'propia');
    expect(fetch.mock.calls[0][0]).toBe('https://api.sahmk.sa/api/v1/quote/2222/');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'x-api-key': 'propia' });
  });

  it('sin clave del usuario, o con ella en la URL, no llama a SAHMK', async () => {
    const { fetch, call } = setup(undefined);
    await expect(call('sahmk/quote/2222/?apikey=propia')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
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

  it('pasa la clave de MansaAPI del usuario en la cabecera y no la devuelve', async () => {
    const { fetch, call } = setup(undefined, '{"error":"bad key propia"}');
    const res = await call('mansa/markets/search?q=mtn', 'Bearer propia');
    expect(fetch.mock.calls[0][0]).toBe('https://mansaapi.com/api/v1/markets/search?q=mtn');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ authorization: 'Bearer propia' });
    expect(await res.text()).toBe('{"error":"bad key ***"}');
  });

  it('MansaAPI sin clave del usuario no llama al proveedor', async () => {
    const { fetch, call } = setup('secreta');
    await expect(call('mansa/markets/search?q=mtn')).rejects.toMatchObject({ code: 'not_configured' });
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

  it('pasa la clave de IndianAPI solo en la cabecera', async () => {
    const { fetch, call } = setup(undefined, '{"eco":"propia"}');
    const res = await call('indianapi/stock?name=TCS', 'propia');
    expect(fetch.mock.calls[0][0]).toBe('https://stock.indianapi.in/stock?name=TCS');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'x-api-key': 'propia' });
    expect(await res.text()).toBe('{"eco":"***"}');
  });

  it('sin clave del usuario no llama a IndianAPI', async () => {
    const { fetch, call } = setup('secreta');
    await expect(call('indianapi/stock?name=TCS')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('manda la clave de J-Quants del usuario en la cabecera y no en la URL', async () => {
    const { fetch, call } = setup('secreta', '{"message":"propia"}');
    const res = await call('jquants/equities/bars/daily?code=7203&apikey=propia');
    expect(fetch.mock.calls[0][0]).toBe('https://api.jquants.com/v2/equities/bars/daily?code=7203');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'x-api-key': 'propia' });
    expect(await res.text()).toBe('{"message":"***"}');
  });

  it('no usa nunca una clave del servidor para J-Quants', async () => {
    const { fetch, call } = setup('secreta');
    await expect(call('jquants/equities/bars/daily?code=7203')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('manda la clave de NZXplorer en la cabecera y no en la URL', async () => {
    const { fetch, call } = setup(undefined);
    await call('nzxplorer/prices/AIR?days=5', 'propia');
    expect(fetch.mock.calls[0][0]).toBe('https://nzxplorer.co.nz/api/v1/prices/AIR?days=5');
    expect(fetch.mock.calls[0][1]?.headers).toEqual({ 'x-api-key': 'propia' });
  });

  it('NZXplorer no acepta la clave en la URL', async () => {
    const { fetch, call } = setup(undefined);
    await expect(call('nzxplorer/prices/AIR?api_key=propia')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('NZXplorer sin clave del usuario no llama al proveedor', async () => {
    const { fetch, call } = setup('secreta');
    await expect(call('nzxplorer/prices/AIR')).rejects.toMatchObject({ code: 'not_configured' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sin clave en el servidor responde not_configured', async () => {
    const { call } = setup(undefined);
    await expect(call('twelvedata/quote?symbol=AAPL')).rejects.toMatchObject({ code: 'not_configured' });
  });
});
