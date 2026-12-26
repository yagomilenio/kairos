import { createServer } from 'node:http';
import { createApp } from './app';
import { createLimiter, limited } from './limit';
import { createAlphaVantage } from './providers/alphavantage';
import { createBinance } from './providers/binance';
import { createCoinGecko } from './providers/coingecko';
import { createEodhd } from './providers/eodhd';
import { createTwelveData } from './providers/twelvedata';

const env = process.env;
const app = createApp([
  createBinance(),
  createCoinGecko({ key: env.COINGECKO_API_KEY }),
  createTwelveData({ key: env.TWELVEDATA_API_KEY }),
  createEodhd({ key: env.EODHD_API_KEY }),
  createAlphaVantage({ key: env.ALPHAVANTAGE_API_KEY }),
]);
const allow = createLimiter(Number(env.RATE_LIMIT_PER_MINUTE) || 60);

async function handle(method: string, path: string, client: string): Promise<Response> {
  const url = new URL(`http://localhost${path}`);
  if (url.pathname !== '/health' && !allow(client)) return limited();
  return app(new Request(url, { method }));
}

const server = createServer((req, res) => {
  // La IP de la conexión: X-Forwarded-For lo puede falsificar cualquier cliente.
  handle(req.method ?? 'GET', req.url ?? '/', req.socket.remoteAddress ?? '')
    .then(async (response) => {
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    })
    .catch(() => {
      res.writeHead(400).end();
    });
});

// Solo local salvo que se pida otra cosa con HOST.
const host = env.HOST ?? '127.0.0.1';
const port = Number(env.PORT) || 8787;
server.listen(port, host, () => console.log(`Kairos API en http://${host}:${port}`));
