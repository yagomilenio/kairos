import { createServer, type IncomingMessage } from 'node:http';
import { ALERT_QUERIES, DEFAULT_LIMITS, createAlertStore, startAlertChecks } from './alerts';
import { createApp } from './app';
import { createProviderFetch } from './budget';
import { accessToken, corsOrigins, createHandler, positiveInt } from './http';
import { createLimiter } from './limit';
import { createAlphaVantage } from './providers/alphavantage';
import { createBinance } from './providers/binance';
import { createCoinGecko } from './providers/coingecko';
import { createEodhd } from './providers/eodhd';
import { createTwelveData } from './providers/twelvedata';
import { createRelay } from './relay';
import { createStreamTunnel } from './stream';

const env = process.env;

/** Valores prudentes, por debajo o en el límite de cada plan gratuito. Ver services/api/README.md. */
const upstream = (name: string, perDay: number, ttlSeconds: number) =>
  createProviderFetch({ perDay: positiveInt(env, `DAILY_LIMIT_${name}`, perDay), ttlMs: ttlSeconds * 1000 });

const keys = {
  coingecko: env.COINGECKO_API_KEY,
  twelvedata: env.TWELVEDATA_API_KEY,
  eodhd: env.EODHD_API_KEY,
  alphavantage: env.ALPHAVANTAGE_API_KEY,
};

const fetches = {
  binance: upstream('BINANCE', 100_000, 5),
  coingecko: upstream('COINGECKO', 300, 60),
  twelvedata: upstream('TWELVEDATA', 700, 60),
  eodhd: upstream('EODHD', 18, 900),
  alphavantage: upstream('ALPHAVANTAGE', 23, 3_600),
};

const adapters = [
  createBinance({ fetch: fetches.binance }),
  createCoinGecko({ key: keys.coingecko, fetch: fetches.coingecko }),
  createTwelveData({ key: keys.twelvedata, fetch: fetches.twelvedata }),
  createEodhd({ key: keys.eodhd, fetch: fetches.eodhd }),
  createAlphaVantage({ key: keys.alphavantage, fetch: fetches.alphavantage }),
];
const alerts = createAlertStore({
  file: env.ALERTS_FILE,
  limits: {
    devices: positiveInt(env, 'ALERTS_MAX_DEVICES', DEFAULT_LIMITS.devices),
    perDevice: positiveInt(env, 'ALERTS_MAX_PER_DEVICE', DEFAULT_LIMITS.perDevice),
    total: positiveInt(env, 'ALERTS_MAX_TOTAL', DEFAULT_LIMITS.total),
  },
  perDay: Object.fromEntries(
    Object.entries(ALERT_QUERIES).map(([id, q]) => [id, positiveInt(env, `ALERTS_DAILY_${id.toUpperCase()}`, q.perDay)]),
  ),
});
const relay = createRelay({
  binance: { fetch: fetches.binance },
  coingecko: { fetch: fetches.coingecko, key: keys.coingecko },
  twelvedata: { fetch: fetches.twelvedata, key: keys.twelvedata },
  eodhd: { fetch: fetches.eodhd, key: keys.eodhd },
  alphavantage: { fetch: fetches.alphavantage, key: keys.alphavantage },
});
const app = createApp(adapters, alerts, relay);
startAlertChecks(alerts, new Map(adapters.map((a) => [a.id, a])), positiveInt(env, 'ALERTS_CHECK_SECONDS', 0));

// Solo local salvo que se pida otra cosa con HOST.
const host = env.HOST ?? '127.0.0.1';
const token = accessToken(env, Object.values(keys).some(Boolean), host);
const handle = createHandler({
  token,
  app,
  allow: createLimiter(positiveInt(env, 'RATE_LIMIT_PER_MINUTE', 600)),
  origins: corsOrigins(env, Object.values(keys).some(Boolean)),
  proxyHops: positiveInt(env, 'TRUSTED_PROXY_HOPS', 0),
});

/** Una alerta ocupa muy poco: se corta antes de acumular un cuerpo grande. */
async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk;
    if (body.length > 4096) throw new Error('cuerpo demasiado grande');
  }
  return body;
}

const server = createServer((req, res) => {
  const forwardedFor = req.headers['x-forwarded-for'];
  readBody(req)
    .then((body) => handle({
    body,
    authorization: req.headers.authorization,
    apiToken: req.headers['x-api-token']?.toString(),
    method: req.method ?? 'GET',
    path: req.url ?? '/',
    remoteAddress: req.socket.remoteAddress ?? '',
    origin: req.headers.origin,
    forwardedFor: Array.isArray(forwardedFor) ? forwardedFor.join(',') : forwardedFor,
  }))
    .then(async (response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    })
    .catch(() => {
      res.writeHead(400).end();
    });
});

server.on('upgrade', createStreamTunnel({ token }));

const port = positiveInt(env, 'PORT', 8787);
server.listen(port, host, () => console.log(`Kairos API en http://${host}:${port}`));
