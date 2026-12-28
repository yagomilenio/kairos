# Kairos API

Backend que guarda las claves de los proveedores en el servidor. El contrato está en `packages/contract/openapi.json` y se genera desde `src/openapi.ts` con `npm run contract:generate`.

```bash
npm run api:build
npm run api:start
node --env-file=.env services/api/dist/server.js   # con variables en .env (ignorado por git)
```

## Variables

| Variable | Por defecto | Para qué |
| --- | --- | --- |
| `HOST` / `PORT` | `127.0.0.1` / `8787` | Dónde escucha |
| `TWELVEDATA_API_KEY`, `EODHD_API_KEY`, `ALPHAVANTAGE_API_KEY` | vacías | Sin clave, ese proveedor responde `not_configured` |
| `COINGECKO_API_KEY` | vacía | Opcional (clave demo) |
| `ALERTS_FILE` | vacía | Fichero donde persistir las alertas; sin él se pierden al reiniciar |
| `ALERTS_CHECK_SECONDS` | `0` | Cada cuánto evaluar las alertas sin que nadie las consulte (mínimo 60; `0` lo desactiva). Gasta cupo del proveedor |
| `CORS_ORIGINS` | vacía | Orígenes web permitidos, separados por comas y sin barra final |
| `ALERTS_MAX_DEVICES` | `100` | Dispositivos registrados; al llenarse sale el más antiguo sin alertas |
| `ALERTS_MAX_PER_DEVICE` | `20` | Alertas por dispositivo |
| `ALERTS_MAX_TOTAL` | `200` | Alertas en total |
| `ALERTS_DAILY_BINANCE`, `_COINGECKO`, `_TWELVEDATA`, `_EODHD`, `_ALPHAVANTAGE` | `20000`, `100`, `200`, `6`, `5` | Consultas diarias que pueden gastar las alertas, dentro del `DAILY_LIMIT_*` |
| `RATE_LIMIT_PER_MINUTE` | `120` | Peticiones y conexiones en directo nuevas por IP y minuto |
| `TRUSTED_PROXY_HOPS` | `0` | Proxies propios delante del servidor |
| `DAILY_LIMIT_BINANCE` | `100000` | Consultas reales al proveedor por día UTC |
| `DAILY_LIMIT_COINGECKO` | `300` | Igual |
| `DAILY_LIMIT_TWELVEDATA` | `700` | Igual |
| `DAILY_LIMIT_EODHD` | `18` | Igual |
| `DAILY_LIMIT_ALPHAVANTAGE` | `23` | Igual |

Los presupuestos dejan margen bajo los planes gratuitos conocidos; revísalos con el plan que contrates. Un `0` desactiva las consultas a ese proveedor.

## Acceso y límites

La API no pide token: cualquiera que llegue a ella puede usarla. Cada usuario pone en la app sus claves de proveedor y el servidor las reenvía.

- Por IP (en IPv6, por bloque /64): `RATE_LIMIT_PER_MINUTE`, 10 conexiones en directo a la vez y 5 registros de dispositivo por hora.
- En total: 500 conexiones en directo.
- Sirve la API solo por HTTPS fuera de local, o las claves de los usuarios viajan en claro.

## Claves de proveedor y licencias

No definas claves de proveedor en un servidor accesible: cualquiera gastaría su cupo. Además, tenerlas **no da derecho a mostrar ni redistribuir datos** a otras personas. Los planes personales de Twelve Data, EODHD y Alpha Vantage no lo permiten: no definas sus claves en un despliegue abierto a otros sin una licencia escrita que lo autorice. Sin clave, el proveedor responde `not_configured` y la app usa la clave propia de cada usuario (BYOK), si la tiene. Detalle y fuentes en la [investigación de mercados](../../docs/investigacion-mercados.md).

## Cuando exista un dominio

Pon el origen exacto de la web en `CORS_ORIGINS` (por ejemplo `https://tu-dominio.example`). La app Android de Capacitor usa `https://localhost`. No se admite `*` si hay claves en el servidor. CORS solo frena a los navegadores: no protege la API de otros clientes.

Si pones un proxy delante, indica en `TRUSTED_PROXY_HOPS` cuántos hay (normalmente `1`). Sin proxy déjalo en `0`, o cualquiera podría falsificar su IP con `X-Forwarded-For`.

## Límites conocidos

- La caché, los presupuestos y el límite por IP viven en memoria: se pierden al reiniciar y cada instancia cuenta por separado.
- Las alertas del servidor se evalúan al consultarlas y, con `ALERTS_CHECK_SECONDS`, también periódicamente. No hay avisos push, y la web y Android registran las suyas. Cada símbolo se repite como mucho cada 15 minutos (CoinGecko, Twelve Data), 6 horas (EODHD) o 12 horas (Alpha Vantage). Los topes de alertas no cubren `/v1/quote` ni `/v1/candles`, que gastan el mismo cupo.
- No hay cuentas: los presupuestos diarios son comunes, y entre varias IP se pueden agotar.
- Solo Binance se ha probado contra el proveedor real; el resto, con respuestas simuladas.
- Xetra (Alemania) está implementado sobre EODHD, pero sin registrar en el servidor hasta tener una clave real.

## Desplegar en Netlify

`netlify/server/index.ts` sirve la API (incluido el WebSocket) y `netlify/functions/check-alerts.ts` revisa las alertas cada 15 minutos sin despertar el servidor. Netlify Server está en acceso anticipado.

1. Crea una base de datos en Turso y un token.
2. En el sitio de Netlify define `TURSO_DATABASE_URL`, `TURSO_AUTH_TOKEN` y las claves de los proveedores. Sin las dos primeras el servidor no arranca.
3. Si la web se sirve desde otro dominio, define `CORS_ORIGINS` con sus orígenes, incluido `https://localhost` para la app Android.
4. Compila la web y la app con `VITE_API_URL` apuntando al sitio.
