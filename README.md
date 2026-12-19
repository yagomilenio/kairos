# Kairos

Gráficos de velas en el navegador, con herramientas de dibujo, indicadores, watchlist y replay. Web estática, sin backend.

Inspirado en OpenBar (margbug01/OpenBar).

## Stack

- TypeScript + Vite + React (el gráfico se monta como un componente con refs y el resto de la UI es estado simple).
- [Lightweight Charts](https://github.com/tradingview/lightweight-charts) para velas e indicadores, con una capa canvas propia encima para los dibujos.
- Vitest para la lógica pura.

## Funciones (fase 1)

- Cripto spot desde las APIs públicas de Binance (`data-api.binance.vision`): históricos por REST con paginación hacia atrás y kline por WebSocket con reconexión.
- Indicadores: SMA, EMA, Bollinger, volumen, RSI (Wilder), MACD, KDJ.
- Dibujos anclados a (tiempo, precio): tendencia, rayo, línea horizontal y vertical, rectángulo, Fibonacci, texto. Deshacer/rehacer con instantáneas.
- Watchlist, ajustes y dibujos persistidos en `localStorage`.
- Replay de barras con velocidades 0.5/1/2/5/10.
- Copia de seguridad opcional en Google Drive (ver más abajo).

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

## Estructura

- `src/indicators.ts`: fórmulas de indicadores.
- `src/binance.ts`: REST, WebSocket y fusión de velas.
- `src/drawings.ts`: modelo de dibujos, mapeo tiempo/índice, historial y persistencia.
- `src/replay.ts`, `src/settings.ts`: lógica de replay y ajustes.
- `src/backup.ts`: snapshot, marcas de tiempo, fusión y validación (lógica pura).
- `src/drive.ts`: cliente de Drive (`appDataFolder`) y `syncWithDrive`.
- `src/google-auth.ts`: autorización con Google Identity Services.
- `src/Chart.tsx`, `src/App.tsx`: interfaz.

## Limitaciones conocidas

- Solo spot de Binance.
- Los dibujos se pueden mover y reformar arrastrándolos, pero no se puede cambiar su color, grosor ni texto tras crearlos.
- Sin alertas, sin trading, sin Pine.
- Sincronización:
  - No hay bloqueo entre leer y escribir en Drive: dos dispositivos sincronizando a la vez pueden pisarse.
  - Gana la marca más alta según el reloj de cada dispositivo; un reloj muy adelantado ganaría siempre.
  - Los dibujos creados antes de existir la sincronización, de un símbolo que no esté en la watchlist ni sea el actual, no se suben hasta que se editen.
  - Los ajustes (símbolo, intervalo, indicadores y watchlist) comparten una sola marca: si dos dispositivos los cambian por separado, gana uno entero y se pierde el cambio del otro. Sincronizar también puede cambiar el símbolo o el intervalo que estás viendo.
  - El flujo real de login con Google no está cubierto por los tests automáticos (solo el cliente contra un Drive simulado).
