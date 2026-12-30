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
| `OANOR_API_KEY` | vacía | Acciones de Emiratos, Sudáfrica, Hong Kong y Nueva Zelanda. El plan gratuito son 50 llamadas por mercado en total, sin renovación |
| `COINGECKO_API_KEY` | vacía | Opcional (clave demo) |
| `CORS_ORIGINS` | vacía | Orígenes web permitidos, separados por comas y sin barra final |
| `RATE_LIMIT_PER_MINUTE` | `120` | Peticiones y conexiones en directo nuevas por IP y minuto |
| `TRUSTED_PROXY_HOPS` | `0` | Proxies propios delante del servidor |
| `DAILY_LIMIT_BINANCE` | `100000` | Consultas reales al proveedor por día UTC |
| `DAILY_LIMIT_COINGECKO` | `300` | Igual |
| `DAILY_LIMIT_TWELVEDATA` | `700` | Igual |
| `DAILY_LIMIT_EODHD` | `18` | Igual |
| `DAILY_LIMIT_ALPHAVANTAGE` | `23` | Igual |
| `DAILY_LIMIT_MANSA` | `100` | Igual, contado por clave de usuario; MansaAPI no tiene clave de servidor |
| `DAILY_LIMIT_OANOR` | `10` | Igual, sumando los cuatro mercados |
| `DAILY_LIMIT_JQUANTS` | `7200` | Igual, contado por cada clave de usuario |

Los presupuestos dejan margen bajo los planes gratuitos conocidos; revísalos con el plan que contrates. Un `0` desactiva las consultas a ese proveedor.

## Acceso y límites

La API no pide token: cualquiera que llegue a ella puede usarla. Cada usuario pone en la app sus claves de proveedor y el servidor las reenvía.

- Por IP (en IPv6, por bloque /64): `RATE_LIMIT_PER_MINUTE` y 10 conexiones en directo a la vez.
- En total: 500 conexiones en directo.
- Sirve la API solo por HTTPS fuera de local, o las claves de los usuarios viajan en claro.

## Claves de proveedor y licencias

No definas claves de proveedor en un servidor accesible: cualquiera gastaría su cupo. Además, tenerlas **no da derecho a mostrar ni redistribuir datos** a otras personas. Los planes personales de Twelve Data, EODHD y Alpha Vantage no lo permiten: no definas sus claves en un despliegue abierto a otros sin una licencia escrita que lo autorice. Sin clave, el proveedor responde `not_configured` y la app usa la clave propia de cada usuario (BYOK), si la tiene. Detalle y fuentes en la [investigación de mercados](../../docs/investigacion-mercados.md).

J-Quants no tiene variable de clave: el relé solo acepta la de quien pregunta y la envía en la cabecera `x-api-key`.

## Cuando exista un dominio

Pon el origen exacto de la web en `CORS_ORIGINS` (por ejemplo `https://tu-dominio.example`). La app Android de Capacitor usa `https://localhost`. No se admite `*` si hay claves en el servidor. CORS solo frena a los navegadores: no protege la API de otros clientes.

Si pones un proxy delante, indica en `TRUSTED_PROXY_HOPS` cuántos hay (normalmente `1`). Sin proxy déjalo en `0`, o cualquiera podría falsificar su IP con `X-Forwarded-For`.

## Límites conocidos

- La caché, los presupuestos y el límite por IP viven en memoria: se pierden al reiniciar y cada instancia cuenta por separado.
- No hay cuentas: los presupuestos diarios son comunes, y entre varias IP se pueden agotar.
- Solo Binance se ha probado contra el proveedor real; el resto, con respuestas simuladas.
- Xetra (Alemania) está implementado sobre EODHD, pero sin registrar en el servidor hasta tener una clave real.

## Desplegar en Netlify

`netlify.toml` publica la web y `netlify/functions/api.ts` sirve la API en el mismo sitio, con Netlify Functions, que entra en el plan gratuito. No mantiene WebSockets: las velas en directo se consultan cada 10 segundos. Con servidor propio (`npm run api:start`) van por WebSocket.

Las Functions corren por defecto en Ohio. Cada instancia tiene su propia caché y sus propios límites, así que protegen menos los cupos de los proveedores.

1. En el sitio de Netlify define las claves de los proveedores que vayas a usar (opcionales).
2. Si la web se sirve desde otro dominio, define `CORS_ORIGINS` con sus orígenes, incluido `https://localhost` para la app Android.
3. La web del sitio ya se compila apuntando a su API. Para la app, o una web alojada en otro sitio, compila con `VITE_API_URL` apuntando al sitio.
