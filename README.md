# Kairos

Gráficos de velas en el navegador, con herramientas de dibujo, indicadores, watchlist y replay. Web estática, sin backend.

Inspirado en OpenBar (margbug01/OpenBar).

## Stack

- TypeScript + Vite + React (el gráfico se monta como un componente con refs y el resto de la UI es estado simple).
- [Lightweight Charts](https://github.com/tradingview/lightweight-charts) para velas e indicadores, con una capa canvas propia encima para los dibujos.
- Vitest para la lógica pura.

## Funciones

- Cripto spot desde las APIs públicas de Binance (`data-api.binance.vision`): históricos por REST con paginación hacia atrás y kline por WebSocket con reconexión.
- Indicadores: SMA, EMA, Bollinger, volumen, RSI (Wilder), MACD, KDJ.
- Dibujos anclados a (tiempo, precio): tendencia, rayo, línea horizontal y vertical, rectángulo, Fibonacci, texto. Deshacer/rehacer con instantáneas.
- Watchlist, ajustes y dibujos persistidos en `localStorage`.
- Alertas de precio por símbolo (cruce por encima o por debajo de un nivel), con línea en el gráfico y aviso del navegador. Ver "Alertas de precio" más abajo.
- Replay de barras con velocidades 0.5/1/2/5/10.
- Copia de seguridad opcional en Google Drive (ver más abajo).
- Comparación con un segundo símbolo y exportación del gráfico a CSV y PNG.
- Screener de la watchlist con columnas elegibles (precio, técnicos, rendimiento, riesgo, volumen y mercado).
- Gráfico de acciones de EE. UU. con el widget de TradingView, sin clave. En acciones no funcionan los dibujos, indicadores, alertas, comparación, replay ni exportación propios de Kairos.
- Analizador de acciones: EE. UU. con Finnhub (cada usuario pone su clave) y España con un widget de TradingView.

## Fuentes de datos y condiciones

La licencia de este repositorio cubre el código, **no los datos ni los servicios de terceros**. Quien use o aloje la app debe revisar y cumplir las condiciones de cada uno:

- Binance: velas y ticker de cripto.
- CoinGecko: datos de mercado del screener.
- Finnhub: acciones de EE. UU. La clave es personal: se guarda en el navegador y no debe compartirse.
- TradingView: widget del mercado español (URL no documentada, puede dejar de funcionar) y la librería Lightweight Charts (Apache-2.0; conserva la atribución del pie).
- Google: inicio de sesión y Drive, solo si se configura la sincronización.

Los datos, ratings y alertas son orientativos y no son una recomendación de inversión.

## Scripts

```
npm install
npm run dev      # servidor de desarrollo
npm test         # tests (Vitest)
npm run build    # tsc + build estático en dist/
npm run verify   # typecheck + tests + build
npm run e2e      # tests de navegador (Playwright)
```

## Sincronización con Google Drive (opcional)

Sin configurar nada, la app funciona igual y el botón "Sincronizar Drive" no aparece. Para activarlo:

1. En Google Cloud, crea un ID de cliente OAuth de tipo "Aplicación web" y habilita la API de Google Drive.
2. Añade en "Orígenes de JavaScript autorizados" cada origen desde el que se sirva la app (por ejemplo `http://localhost:5173` y tu dominio de despliegue).
3. Si la pantalla de consentimiento está en modo "Pruebas", añade tu cuenta como usuario de prueba.
4. Crea un fichero `.env.local` (ignorado por git) con:

```
VITE_GOOGLE_CLIENT_ID=tu-id-de-cliente.apps.googleusercontent.com
```

El ID de cliente queda incluido en el bundle público; no es un secreto y la app no usa ningún client secret.

Cómo funciona:

- Se usa solo el permiso `drive.appdata`: un único fichero (`kairos-backup.json`) en una carpeta privada de la app, que no aparece en el Drive del usuario ni da acceso al resto de sus ficheros.
- El token de acceso vive solo en memoria. Al recargar la página hay que volver a autorizar.
- Al sincronizar se descarga el backup, se fusiona con lo local y se sube el resultado. Gana el cambio más reciente, por separado para los ajustes y para los dibujos de cada símbolo. Vaciar los dibujos de un símbolo cuenta como cambio y se propaga.
- Las marcas de tiempo se guardan en `kairos:sync-meta`, aparte de los datos, así que el formato local anterior no cambia.
- Si el fichero de Drive no es un backup válido (JSON roto u otra versión), la sincronización falla y no lo sobrescribe.

## Alertas de precio

**Solo funcionan con la pestaña abierta.** No hay backend que vigile el precio: si cierras la pestaña o el navegador, las alertas no se evalúan y no avisan. La interfaz lo indica en el propio panel.

- Se crean desde el panel "Alertas" (barra derecha) escribiendo un nivel. La dirección se deduce: por encima del último precio, la alerta salta al subir hasta el nivel; por debajo, al bajar.
- Se evalúan con el precio en vivo (cierre de la última vela recibida), no con el replay.
- Cada alerta se dispara una sola vez y queda marcada como disparada; su línea pasa a punteada gris.
- La primera lectura de precio tras abrir la página, cambiar de símbolo o de intervalo no dispara nada: solo cuenta un cruce entre dos lecturas consecutivas. Llegar exactamente al nivel cuenta como cruce; partir exactamente del nivel, no.
- El aviso nativo (`Notification`) pide permiso solo al crear una alerta, nunca al cargar la página. Si el permiso se deniega, o el navegador no lo admite, el aviso sale dentro de la página.
- Persistencia en `localStorage` con clave `kairos:alerts:<SIMBOLO>`. No entran en la copia de seguridad de Drive.
- Como el precio llega por WebSocket, un movimiento rápido entre dos mensajes puede saltarse un nivel sin ser leído; la comparación es entre lecturas, no entre máximos y mínimos de la vela.

## Estructura

- `src/indicators.ts`: fórmulas de indicadores.
- `src/binance.ts`: REST, WebSocket y fusión de velas.
- `src/drawings.ts`: modelo de dibujos, mapeo tiempo/índice, historial y persistencia.
- `src/replay.ts`, `src/settings.ts`: lógica de replay y ajustes.
- `src/backup.ts`: snapshot, marcas de tiempo, fusión y validación (lógica pura).
- `src/drive.ts`: cliente de Drive (`appDataFolder`) y `syncWithDrive`.
- `src/google-auth.ts`: autorización con Google Identity Services.
- `src/alerts.ts`: alertas de precio (cruce, evaluación y persistencia; lógica pura).
- `src/useAlerts.ts`, `src/Alerts.tsx`: estado, avisos y panel de alertas.
- `src/Chart.tsx`, `src/App.tsx`: interfaz.

## Limitaciones conocidas

- Gráfico y screener: solo cripto spot de Binance.
- Analizador de acciones: lista fija de valores de EE. UU., sujeta a los límites del plan de Finnhub.
- Los dibujos se pueden mover y reformar arrastrándolos, pero no se puede cambiar su color, grosor ni texto tras crearlos.
- Sin trading, sin Pine.
- Alertas: solo con la pestaña abierta, solo de precio, y fuera de la copia de Drive (ver "Alertas de precio").
- Sincronización:
  - No hay bloqueo entre leer y escribir en Drive: dos dispositivos sincronizando a la vez pueden pisarse.
  - Gana la marca más alta según el reloj de cada dispositivo; un reloj muy adelantado ganaría siempre.
  - Los dibujos creados antes de existir la sincronización, de un símbolo que no esté en la watchlist ni sea el actual, no se suben hasta que se editen.
  - Los ajustes (símbolo, intervalo, indicadores y watchlist) comparten una sola marca: si dos dispositivos los cambian por separado, gana uno entero y se pierde el cambio del otro. Sincronizar también puede cambiar el símbolo o el intervalo que estás viendo.
  - El flujo real de login con Google no está cubierto por los tests automáticos (solo el cliente contra un Drive simulado).

## Licencia

[MIT](LICENSE).
