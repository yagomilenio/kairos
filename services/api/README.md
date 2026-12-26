# Kairos API

Backend opcional que guarda las claves de los proveedores en el servidor. El contrato está en `packages/contract/openapi.yaml`.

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
| `RATE_LIMIT_PER_MINUTE` | `60` | Peticiones por IP y minuto |
| `TRUSTED_PROXY_HOPS` | `0` | Proxies propios delante del servidor |
| `DAILY_LIMIT_BINANCE` | `100000` | Consultas reales al proveedor por día UTC |
| `DAILY_LIMIT_COINGECKO` | `300` | Igual |
| `DAILY_LIMIT_TWELVEDATA` | `700` | Igual |
| `DAILY_LIMIT_EODHD` | `18` | Igual |
| `DAILY_LIMIT_ALPHAVANTAGE` | `23` | Igual |

Los presupuestos dejan margen bajo los planes gratuitos conocidos; revísalos con el plan que contrates. Un `0` desactiva las consultas a ese proveedor.

## Cuando exista un dominio

Pon el origen exacto de la web en `CORS_ORIGINS` (por ejemplo `https://tu-dominio.example`). La app Android de Capacitor usa `https://localhost`. No se admite `*` si hay claves. CORS solo frena a los navegadores: no protege la API de otros clientes.

Si pones un proxy delante, indica en `TRUSTED_PROXY_HOPS` cuántos hay (normalmente `1`). Sin proxy déjalo en `0`, o cualquiera podría falsificar su IP con `X-Forwarded-For`.

## Límites conocidos

- La caché, los presupuestos y el límite por IP viven en memoria: se pierden al reiniciar y cada instancia cuenta por separado.
- Las alertas del servidor se evalúan al consultarlas y, con `ALERTS_CHECK_SECONDS`, también periódicamente. No hay avisos push, y la web y Android registran las suyas. Cada símbolo se repite como mucho cada 15 minutos (CoinGecko, Twelve Data), 6 horas (EODHD) o 12 horas (Alpha Vantage). Los topes de alertas no cubren `/v1/quote` ni `/v1/candles`, que siguen abiertos y gastan el mismo cupo.
- Registrar un dispositivo no requiere cuenta, y no hay autenticación en los datos: varias IP pueden agotar el presupuesto del día.
- Solo Binance se ha probado contra el proveedor real; el resto, con respuestas simuladas.
- Xetra (Alemania) está implementado sobre EODHD, pero sin registrar en el servidor hasta tener una clave real.
