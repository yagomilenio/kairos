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

## Lista de bolsas para ir añadiendo

Consultado el 28-12-2026. Plan: el individual mínimo de Twelve Data (uso personal). La marca de `app` se pondrá al añadir cada una.

| País | Bolsa | MIC | Twelve Data | EODHD | app |
|---|---|---|---|---|---|
| Argentina | BCBA | XBUE | Pro | sí | [ ] |
| Australia | CXA | CXAC | Pro | - | [ ] |
| Australia | ASX | XASX | Pro | sí | [ ] |
| Austria | VSE | XWBO | Pro | sí | [ ] |
| Belgium | Euronext | XBRU | Grow | sí | [ ] |
| Botswana | BSE | XBOT | Ultra | sí | [ ] |
| Brazil | Bovespa | BVMF | Grow | sí | [ ] |
| Canada | NEO | NEOE | Pro | sí | [ ] |
| Canada | CSE | XCNQ | Grow | - | [ ] |
| Canada | TSX | XTSE | Grow | sí | [ ] |
| Canada | TSXV | XTSX | Grow | sí | [ ] |
| Chile | BVS | XSGO | Pro | sí | [ ] |
| China | SZSE | XSHE | Pro | sí | [ ] |
| China | SSE | XSHG | Pro | sí | [ ] |
| Colombia | BVC | XBOG | Ultra | - | [ ] |
| Czech Republic | PSE | XPRA | Pro | sí | [ ] |
| Denmark | OMXC | XCSE | Pro | sí | [ ] |
| Egypt | EGX | XCAI | Pro | sí | [ ] |
| Estonia | OMXT | XTAL | Pro | - | [ ] |
| Finland | OMXH | XHEL | Pro | sí | [ ] |
| France | Euronext | XPAR | Grow | sí | [ ] |
| Germany | XBER | XBER | Grow | - | [ ] |
| Germany | XDUS | XDUS | Grow | sí | [ ] |
| Germany | XETR | XETR | Grow | sí | [ ] |
| Germany | FSX | XFRA | Grow | sí | [ ] |
| Germany | XHAM | XHAM | Grow | sí | [ ] |
| Germany | XHAN | XHAN | Grow | sí | [ ] |
| Germany | Munich | XMUN | Grow | sí | [ ] |
| Germany | XSTU | XSTU | Grow | sí | [ ] |
| Greece | ASE | ASEX | Pro | sí | [ ] |
| Hong Kong | HKEX | XHKG | Pro | - | [ ] |
| Hungary | BSE | XBUD | Pro | sí | [ ] |
| Iceland | ICEX | XICE | Ultra | - | [ ] |
| India | BSE | XBOM | Grow | - | [ ] |
| India | NSE | XNSE | Grow | - | [ ] |
| Indonesia | IDX | XIDX | Pro | sí | [ ] |
| Ireland | ISE | XDUB | Grow | sí | [ ] |
| Ireland | XESM | XESM | Pro | - | [ ] |
| Ireland | XMSM | XMSM | Pro | - | [ ] |
| Israel | TASE | XTAE | Pro | - | [ ] |
| Italy | MTA | XMIL | Pro | - | [ ] |
| Jamaica | JSE | XJAM | Ultra | - | [ ] |
| Japan | JPX | XJPX | Pro | - | [ ] |
| Japan | XSAP | XSAP | Pro | - | [ ] |
| Kuwait | XKUW | XKUW | Ultra | - | [ ] |
| Latvia | OMXR | XRIS | Pro | - | [ ] |
| Lithuania | OMXV | XLIT | Pro | - | [ ] |
| Malaysia | MYX | XKLS | Pro | sí | [ ] |
| Mexico | BMV | XMEX | Pro | sí | [ ] |
| Netherlands | Euronext | XAMS | Grow | sí | [ ] |
| New Zealand | NZX | XNZE | Pro | - | [ ] |
| Norway | OSE | XOSL | Pro | sí | [ ] |
| Pakistan | PSX | XKAR | Pro | sí | [ ] |
| Peru | BVL | XLIM | Pro | sí | [ ] |
| Philippines | PSE | XPHS | Ultra | sí | [ ] |
| Poland | GPW | XWAR | Ultra | sí | [ ] |
| Portugal | Euronext | XLIS | Grow | sí | [ ] |
| Qatar | QE | DSMD | Pro | - | [ ] |
| Romania | BVB | XBSE | Ultra | sí | [ ] |
| Russia | MOEX | MISX | Pro | - | [ ] |
| Saudi Arabia | Tadawul | XSAU | Pro | - | [ ] |
| Singapore | SGX | XSES | Pro | - | [ ] |
| South Africa | JSE | XJSE | Pro | - | [ ] |
| South Korea | KONEX | XKON | Pro | - | [ ] |
| South Korea | KOSDAQ | XKOS | Pro | - | [ ] |
| South Korea | KRX | XKRX | Pro | sí | [ ] |
| Spain | BME | XMAD | Pro | sí | [ ] |
| Sweden | SSME | SSME | Pro | - | [ ] |
| Sweden | Spotlight Stock Market | XSAT | Pro | - | [ ] |
| Sweden | OMX | XSTO | Pro | sí | [ ] |
| Switzerland | SIX | XSWX | Pro | sí | [ ] |
| Taiwan | TPEX | ROCO | Pro | sí | [ ] |
| Taiwan | TWSE | XTAI | Pro | sí | [ ] |
| Thailand | SET | XBKK | Pro | sí | [ ] |
| Turkey | BIST | XIST | Grow | - | [ ] |
| United Arab Emirates | ADX | XADS | Pro | - | [ ] |
| United Arab Emirates | DFM | XDFM | Ultra | - | [ ] |
| United Kingdom | LSE | AIMX | Grow | - | [ ] |
| United Kingdom | CBOE | BCXE | Pro | - | [ ] |
| United Kingdom | LSE | XLON | Grow | - | [ ] |
| United States | NYSE | ARCX | Basic | - | [ ] |
| United States | CBOE | BATS | Basic | - | [ ] |
| United States | OTC | EXPM | Basic | - | [ ] |
| United States | IEX | IEXG | Basic | - | [ ] |
| United States | ICE | NYBOT | Basic | - | [ ] |
| United States | BLUE OCEAN | OCEA | Pro | - | [ ] |
| United States | OTC | OTCB | Basic | - | [ ] |
| United States | OTC | OTCM | Grow | sí | [ ] |
| United States | OTC | OTCQ | Basic | - | [ ] |
| United States | OTC | PINX | Basic | - | [ ] |
| United States | OTC | PSGM | Basic | - | [ ] |
| United States | NYSE | XASE | Basic | - | [ ] |
| United States | NASDAQ | XNAS | Basic | sí | [ ] |
| United States | NASDAQ | XNCM | Basic | - | [ ] |
| United States | NASDAQ | XNGS | Basic | - | [ ] |
| United States | NASDAQ | XNMS | Basic | - | [ ] |
| United States | NYSE | XNYS | Basic | sí | [ ] |
| Venezuela | BVCC | BVCA | Pro | - | [ ] |

Solo en EODHD (MIC): XDAR, XGHA, XLUS, XMSW, RSEX, XMAU, XCBO, XUGA, XSTC, XNSA, XZAG.

## Otros tipos de mercado

| Tipo | Opciones vistas | Nota |
|---|---|---|
| Cripto | Binance, Twelve Data, EODHD | |
| Divisas | Twelve Data, EODHD | |
| Futuros | Databento, Massive, CME | Databento sin plan gratuito (125 $ de crédito inicial) |
| Opciones de EE. UU. | Massive, EODHD, Databento | |
| Materias primas, bonos | Twelve Data (Grow), Alpha Vantage, EODHD | |

## Mostrar datos a terceros

- Twelve Data: plan de empresa Venture, desde 149 $/mes. Los precios de fuera de EE. UU. pueden requerir otra aprobación.
- EODHD: hay plan comercial desde 499 €/mes, rotulado como uso interno; la redistribución está sin verificar.
- FMP: exige un acuerdo específico para mostrar datos.

## Alternativas gratuitas

Consultado el 29-12-2026 en lo que publica cada proveedor. Ninguna probada.

| Mercado | Opción | Límites y condiciones |
|---|---|---|
| Europa (UE y Reino Unido) | Sparcero | 50.000/día, sin tarjeta; 15 min de retraso; histórico desde 2025 como pronto, sin ajustar por splits ni dividendos; identifica por ISIN; permite redistribuir si no se cobra, con atribución («Data by Sparcero») |
| Futuros | Massive Basic | 5/min, datos de cierre |
| Opciones de EE. UU. | MarketData.app | 100 créditos/día, datos de hace 24 horas |

Descartadas: Stooq (anuncia que deja de ofrecer datos el 1-1-2027) y Yahoo Finance (sin API oficial; sus condiciones prohíben la recogida automática sin permiso).

## Resto de mercados

Consultado el 29-12-2026 en buscadores y páginas publicadas. Ninguna opción probada. La última columna indica si los datos se pueden enseñar a terceros, que es lo que hace la app.

| Mercado | Opción gratuita | Límites | ¿Mostrar a terceros? |
|---|---|---|---|
| Suiza, Noruega y otras bolsas europeas | EODHD | 20/día, 1 año de histórico | No (uso personal) |
| Australia, Corea, China, Taiwán, Sudeste asiático, Pakistán | EODHD | 20/día, 1 año de histórico | No (uso personal) |
| Brasil, México, Argentina, Chile, Perú | EODHD | 20/día, 1 año de histórico | No (uso personal) |
| África | Mansa | 100/día | Sí, con atribución; las empresas financieras y las plataformas de datos necesitan licencia, y redistribuir los datos requiere otra |
| Japón | J-Quants | 5/min, 2 años, 12 semanas de retraso | No; solo permite apps donde cada usuario pone su propia clave |
| India | DalalOS o IndianAPI | 50 créditos/mes (cierre) o 500 créditos | DalalOS: no para precios. IndianAPI: según un tercero sus términos permiten cualquier uso; sin verificar |
| Arabia Saudí | SAHMK | 100/día, 15 min de retraso | Sin verificar |
| Nueva Zelanda | NZXplorer | 250/día, 5 empresas al día | Sin verificar |
| Hong Kong, Singapur, Emiratos y resto del Golfo | Sin opción gratuita encontrada | | |
| Divisas | Tipos de referencia del BCE (p. ej. vía Frankfurter) | Diarios, no en tiempo real | Sí, con atribución |
| Bonos del Estado | Tesoro de EE. UU. y curva de la zona euro del BCE | Rendimientos diarios, no precios de bonos concretos | Sí (BCE con atribución) |
| Materias primas | EIA (energía), FMI (mensual), API Ninjas (petróleo, oro y plata al cierre) | Según fuente | EIA: sí. FMI y API Ninjas: sin verificar |

Sparcero anuncia además bonos, opciones y futuros de plataformas de la UE y Reino Unido.

Pendiente de comprobar:

- Que el plan gratuito de EODHD dé acceso a todas las bolsas de su lista. Su página de precios indica cobertura global.
- Japón, India, Hong Kong, Singapur, Golfo y Sudáfrica no aparecen en la lista de bolsas de EODHD consultada.
- En Hong Kong, Emiratos, Sudáfrica y Nueva Zelanda, oanor ofrece 50 consultas en total, no renovables; no se cuenta como opción gratuita.
- BYMA anuncia un plan de cierre sin coste, pero sus API no están disponibles para particulares.
