import { ALERT_QUERIES, DEFAULT_LIMITS, createAlertStore } from './alerts';
import { createProviderFetch } from './budget';
import { positiveInt, type Env } from './http';
import { createAlphaVantage } from './providers/alphavantage';
import { createBinance } from './providers/binance';
import { createCoinGecko } from './providers/coingecko';
import { createEodhd } from './providers/eodhd';
import { createTwelveData } from './providers/twelvedata';
import { createTursoStorage } from './turso';

/** Proveedores y almacén de alertas según las variables de entorno. */
export function createServices(env: Env) {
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
    storage: env.TURSO_DATABASE_URL ? createTursoStorage({ url: env.TURSO_DATABASE_URL, token: env.TURSO_AUTH_TOKEN ?? '' }) : undefined,
    limits: {
      devices: positiveInt(env, 'ALERTS_MAX_DEVICES', DEFAULT_LIMITS.devices),
      perDevice: positiveInt(env, 'ALERTS_MAX_PER_DEVICE', DEFAULT_LIMITS.perDevice),
      total: positiveInt(env, 'ALERTS_MAX_TOTAL', DEFAULT_LIMITS.total),
    },
    perDay: Object.fromEntries(
      Object.entries(ALERT_QUERIES).map(([id, q]) => [id, positiveInt(env, `ALERTS_DAILY_${id.toUpperCase()}`, q.perDay)]),
    ),
  });

  return { keys, fetches, adapters, alerts };
}
