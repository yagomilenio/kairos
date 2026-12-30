import { createProviderFetch } from './budget';
import { positiveInt, type Env } from './http';
import { createAlphaVantage } from './providers/alphavantage';
import { createBinance } from './providers/binance';
import { createCoinGecko } from './providers/coingecko';
import { createEodhd } from './providers/eodhd';
import { createOanor } from './providers/oanor';
import { createTwelveData } from './providers/twelvedata';

/** Proveedores según las variables de entorno. */
export function createServices(env: Env) {
  /** Valores prudentes, por debajo o en el límite de cada plan gratuito. Ver services/api/README.md. */
  const upstream = (name: string, perDay: number, ttlSeconds: number) =>
    createProviderFetch({ perDay: positiveInt(env, `DAILY_LIMIT_${name}`, perDay), ttlMs: ttlSeconds * 1000 });

  const keys = {
    coingecko: env.COINGECKO_API_KEY,
    twelvedata: env.TWELVEDATA_API_KEY,
    eodhd: env.EODHD_API_KEY,
    alphavantage: env.ALPHAVANTAGE_API_KEY,
    oanor: env.OANOR_API_KEY,
  };

  const fetches = {
    binance: upstream('BINANCE', 100_000, 5),
    coingecko: upstream('COINGECKO', 300, 60),
    twelvedata: upstream('TWELVEDATA', 700, 60),
    eodhd: upstream('EODHD', 18, 900),
    alphavantage: upstream('ALPHAVANTAGE', 23, 3_600),
    mansa: upstream('MANSA', 100, 900),
    sahmk: upstream('SAHMK', 95, 900),
    sparcero: upstream('SPARCERO', 45_000, 60),
    indianapi: upstream('INDIANAPI', 15, 900),
    oanor: upstream('OANOR', 10, 900),
    // 5 por minuto y por cuenta; solo se usa con la clave de cada usuario
    jquants: upstream('JQUANTS', 7_200, 3_600),
    nzxplorer: upstream('NZXPLORER', 250, 21_600),
  };

  const adapters = [
    createBinance({ fetch: fetches.binance }),
    createCoinGecko({ key: keys.coingecko, fetch: fetches.coingecko }),
    createTwelveData({ key: keys.twelvedata, fetch: fetches.twelvedata }),
    createEodhd({ key: keys.eodhd, fetch: fetches.eodhd }),
    createAlphaVantage({ key: keys.alphavantage, fetch: fetches.alphavantage }),
    createOanor({ key: keys.oanor, fetch: fetches.oanor }),
  ];

  return { keys, fetches, adapters };
}
