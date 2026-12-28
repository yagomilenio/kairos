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
| `API_TOKEN` | vacía | Token de acceso a la API. Obligatorio si hay claves de proveedor o `HOST` no es local |
| `TWELVEDATA_API_KEY`, `EODHD_API_KEY`, `ALPHAVANTAGE_API_KEY` | vacías | Sin clave, ese proveedor responde `not_configured` |
| `COINGECKO_API_KEY` | vacía | Opcional (clave demo) |
| `ALERTS_FILE` | vacía | Fichero donde persistir las alertas; sin él se pierden al reiniciar |
| `ALERTS_CHECK_SECONDS` | `0` | Cada cuánto evaluar las alertas sin que nadie las consulte (mínimo 60; `0` lo desactiva). Gasta cupo del proveedor |
| `CORS_ORIGINS` | vacía | Orígenes web permitidos, separados por comas y sin barra final |
| `ALERTS_MAX_DEVICES` | `100` | Dispositivos registrados; al llenarse sale el más antiguo sin alertas |
| `ALERTS_MAX_PER_DEVICE` | `20` | Alertas por dispositivo |
| `ALERTS_MAX_TOTAL` | `200` | Alertas en total |
| `ALERTS_DAILY_BINANCE`, `_COINGECKO`, `_TWELVEDATA`, `_EODHD`, `_ALPHAVANTAGE` | `20000`, `100`, `200`, `6`, `5` | Consultas diarias que pueden gastar las alertas, dentro del `DAILY_LIMIT_*` |
| `RATE_LIMIT_PER_MINUTE` | `60` | Peticiones por IP y minuto |
| `TRUSTED_PROXY_HOPS` | `0` | Proxies propios delante del servidor |
| `DAILY_LIMIT_BINANCE` | `100000` | Consultas reales al proveedor por día UTC |
| `DAILY_LIMIT_COINGECKO` | `300` | Igual |
| `DAILY_LIMIT_TWELVEDATA` | `700` | Igual |
| `DAILY_LIMIT_EODHD` | `18` | Igual |
| `DAILY_LIMIT_ALPHAVANTAGE` | `23` | Igual |

Los presupuestos dejan margen bajo los planes gratuitos conocidos; revísalos con el plan que contrates. Un `0` desactiva las consultas a ese proveedor.

## Token de acceso

Con `API_TOKEN` definido, todo salvo `/health` y las peticiones `OPTIONS` exige la cabecera `x-api-token`; sin ella la respuesta es 403. El servidor no arranca si falta y hay claves de proveedor o escucha fuera de local. Necesita 32 caracteres ASCII o más, sin espacios:

```bash
openssl rand -hex 32
```

- Cada usuario lo escribe en Ajustes, en la web o en Android. No va incluido en la build.
- Es un único token compartido: quien lo tenga gasta tu cupo, y para revocarlo hay que cambiarlo en el servidor y en todos los dispositivos.
- Detrás de un proxy inverso defínelo aunque no haya claves: escuchar en local no impide que el proxy exponga la API.
- Fuera de local sirve la API solo por HTTPS, o el token viaja en claro.

## Claves de proveedor y licencias

El token controla quién usa el servidor, pero **no da derecho a mostrar ni redistribuir datos** a otras personas. Los planes personales de Twelve Data, EODHD y Alpha Vantage no lo permiten: no definas sus claves en un despliegue abierto a otros sin una licencia escrita que lo autorice. Sin clave, el proveedor responde `not_configured` y la app usa la clave propia de cada usuario (BYOK), si la tiene. Detalle y fuentes en la [investigación de mercados](../../docs/investigacion-mercados.md).

## Cuando exista un dominio

Pon el origen exacto de la web en `CORS_ORIGINS` (por ejemplo `https://tu-dominio.example`). La app Android de Capacitor usa `https://localhost`. No se admite `*` si hay claves. CORS solo frena a los navegadores: no protege la API de otros clientes.

Si pones un proxy delante, indica en `TRUSTED_PROXY_HOPS` cuántos hay (normalmente `1`). Sin proxy déjalo en `0`, o cualquiera podría falsificar su IP con `X-Forwarded-For`.

## Límites conocidos

- La caché, los presupuestos y el límite por IP viven en memoria: se pierden al reiniciar y cada instancia cuenta por separado.
- Las alertas del servidor se evalúan al consultarlas y, con `ALERTS_CHECK_SECONDS`, también periódicamente. No hay avisos push, y la web y Android registran las suyas. Cada símbolo se repite como mucho cada 15 minutos (CoinGecko, Twelve Data), 6 horas (EODHD) o 12 horas (Alpha Vantage). Los topes de alertas no cubren `/v1/quote` ni `/v1/candles`, que gastan el mismo cupo.
- No hay cuentas: el token de acceso es el mismo para todos, y quien lo tenga puede agotar el presupuesto del día.
- Solo Binance se ha probado contra el proveedor real; el resto, con respuestas simuladas.
- Xetra (Alemania) está implementado sobre EODHD, pero sin registrar en el servidor hasta tener una clave real.
