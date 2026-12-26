# Mercados y proveedores de datos

Consultado el 26-12-2026 en las páginas de cada proveedor. Precios y cupos cambian; esto no es asesoramiento legal.

## Requisito antes de desplegar la API

La API (`services/api`, rama `feat/monorepo`) usa las claves del servidor y entrega los datos a terceros.

- Twelve Data: los planes individuales son de uso personal o interno. Mostrar o redistribuir datos requiere un plan o complemento que lo autorice.
- EODHD: el uso personal no permite mostrar, redistribuir ni dar acceso a los datos.
- Alpha Vantage: la licencia es para uso personal no comercial salvo acuerdo escrito.

Propuesta: no definir `TWELVEDATA_API_KEY`, `EODHD_API_KEY` ni `ALPHAVANTAGE_API_KEY` en un despliegue abierto a otros sin licencia escrita. Sin clave, el proveedor responde `not_configured`. La clave propia de cada usuario en el cliente es un caso distinto.

## Proveedores

| Proveedor | Plan gratuito | De pago (mensual) | Licencia leída |
|---|---|---|---|
| Twelve Data | 8/min, 800/día | desde 29 $ | Personal o interno |
| EODHD | 20/día | 19,99 € (EOD), 29,99 € (+intradía), 99,99 € (todo) | Personal en los planes personales |
| Alpha Vantage | 25/día | desde 49,99 $ (75/min) | Personal no comercial |
| Finnhub | 60/min | 3500 $ (All-In-One) | Gratuito: uso personal |
| Tiingo | 50/hora, 1000/día, 500 símbolos/mes | 30 $ individual, 50 $ empresa | Interno; redistribución aparte |
| Marketstack | 100/mes, solo cierre | desde 9,99 $ | Gratuito no comercial; de pago comercial. Redistribución sin verificar |
| Binance (datos públicos) | sin clave | no consultado | Condiciones sin revisar |

## Cobertura de bolsas

Twelve Data, plan individual mínimo:

| Mercado | Retraso indicado | Plan |
|---|---|---|
| Cripto, divisas | tiempo real | Basic |
| Xetra, Londres, París, Ámsterdam, Lisboa | cierre diario | Grow |
| Madrid, México, Argentina | cierre diario | Pro |
| Milán, Tokio, Hong Kong | sin indicar | Pro |

EODHD lista Xetra, Madrid, París, Lisboa, Ámsterdam, Buenos Aires, México, EE. UU., cripto y divisas. No he comprobado el retraso por bolsa.

Finnhub indica en su página de precios que Londres va con 15 minutos de retraso y otros mercados internacionales solo con cierre diario.

## Sin verificar

- CoinGecko (la API ya lo usa): condiciones y cupos.
- Binance: condiciones de redistribución.
- Financial Modeling Prep: la página respondió 403.
- Massive: descargada, no analizada.
- Bolsas de EE. UU. en Twelve Data.
- Tarifas de redistribución de Twelve Data, EODHD y Tiingo.
