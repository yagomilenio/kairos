# Kairos

**Gráficos de velas de cripto y acciones en tu navegador. Sin cuenta, sin servidor obligatorio y con el código abierto.**

Dibuja sobre el gráfico, combina indicadores, ponte alertas y ensaya barra a barra con el replay.

![Gráfico de BTCUSDT en Kairos con Bandas de Bollinger, volumen y RSI](docs/screenshot.png)

## La portada, de arriba abajo

![Recorrido animado por la portada de Kairos](docs/scroll.webp)

## Arranca en un minuto

Necesitas Node.js (el CI usa la versión 24). Para cripto no hace falta ninguna clave.

```bash
git clone https://github.com/yagomilenio/kairos.git
cd kairos
npm install
npm run dev
```

Abre http://localhost:5173.

## Qué puedes hacer

- **Ver el mercado en directo.** Cripto spot de Binance, de 1 minuto a 1 año, con velas, Heikin Ashi, barras, línea, área o baseline.
- **Comparar temporalidades.** Hasta cuatro gráficas del mismo símbolo a la vez.
- **Dibujar.** Tendencias, rayos, líneas, flechas, rectángulos, Fibonacci, medición y texto, con deshacer y rehacer.
- **Usar 13 indicadores.** SMA, EMA, Bollinger, volumen, RSI, MACD, KDJ, ATR, estocástico, CCI, Williams %R, momentum y ADX.
- **Practicar con replay.** Avanza barra a barra, de 0.5x a 10x.
- **Filtrar con el screener.** Tu watchlist en una tabla con las columnas que elijas.
- **Recibir alertas de precio.** En la web, con la pestaña abierta; en la app de Android, también con notificaciones estando cerrada.
- **Llevarte los datos.** Gráfico en PNG, velas en CSV y copia opcional en tu Google Drive.

## Acciones de EE. UU. y España

La gráfica de EE. UU. usa una clave gratuita propia, que se guarda solo en el navegador:

- **Gráfica de acciones de EE. UU.:** [Twelve Data](https://twelvedata.com/pricing).
- **Screener de España:** widget de TradingView, sin clave.

Los fondos de inversión (por ejemplo `FFHBX`) salen en el buscador como «Fondo». Su cotización **no está comprobada** con una clave real: Twelve Data los lista en el plan Basic, pero si no devuelve precios la app lo avisa y no muestra ningún valor.

Las acciones de Toronto (TSX), como `CA:FFH`, no entran en la clave gratuita de Twelve Data: requieren el plan Grow o superior y sus datos son de fin de día. Como alternativa gratuita, la app acepta una clave de [Alpha Vantage](https://www.alphavantage.co/support/#api-key), con estos límites:

- Solo velas diarias, semanales, mensuales y anuales, sin intradía.
- 25 peticiones al día.
- En Android, las alertas con la app cerrada y los widgets solo la usan como respaldo de EODHD: sin clave de EODHD no la usan.

Para Japón, la app acepta tu clave de [J-Quants](https://jpx-jquants.com). El plan gratuito va con 12 semanas de retraso (la gráfica lo indica), cubre 2 años y admite 5 peticiones por minuto. Solo hay velas diarias, semanales, mensuales y anuales, y no dispara alertas. Las peticiones pasan por el relé de la API, que nunca usa una clave de servidor para este proveedor.

Para Suiza (`CH:`), Noruega (`NO:`), Australia (`AU:`), México (`MX:`), China (`CN:`), Corea (`KR:`), Taiwán (`TW:`), Argentina (`AR:`), Chile (`CL:`) y Perú (`PE:`), la app acepta tu clave de [EODHD](https://eodhd.com). El plan gratuito da 20 consultas al día y un año de cierres diarios; las semanas, meses y años se agrupan sin gastar más y cada valor se guarda 12 horas. No hay intradía ni alertas. Las peticiones pasan por el relé de la API, que nunca usa la clave del servidor para este histórico.

La app de Android acepta además una clave de [EODHD](https://eodhd.com) para la cotización de Toronto en favoritos, alertas y widgets. El plan gratuito da 20 consultas al día y los datos llegan con retraso. No da histórico: las gráficas, y los periodos de 7 y 30 días del widget, siguen usando las otras fuentes. Si EODHD falla o su dato ha caducado y también has guardado la clave de Alpha Vantage, se muestra su último cierre, con la fecha, cuando es más reciente. La app, el widget y las alertas comparten la caché de la serie diaria de Alpha Vantage; las series semanal y mensual de las gráficas se descargan aparte.

Con una clave de [MansaAPI](https://mansaapi.com) guardada en los ajustes, la pantalla de inicio de Android (en la web, la pestaña de acciones del Screener) permite buscar valores de las bolsas africanas y ver su precio y variación, sin gráficas ni alertas. El plan gratuito da 100 peticiones al día y exige citar la fuente. Las consultas pasan por el relé del [backend](#backend-opcional).

Para Emiratos (`AE:`), Sudáfrica (`ZA:`), Hong Kong (`HK:`) y Nueva Zelanda (`NZ:`) puedes guardar tu clave de [oanor](https://oanor.com). Solo Emiratos y Sudáfrica tienen gráficas. El símbolo se escribe entero (`AE:EMAAR`) para no gastar cupo al buscar. El plan gratuito son 50 llamadas por mercado en total, sin renovación. Las alertas funcionan con la app abierta; las de Android con la app cerrada y los widgets no usan oanor.

## Tus datos se quedan contigo

Kairos es una web estática. La watchlist, los ajustes y los dibujos viven en `localStorage`, y el navegador pide los datos de mercado directamente a cada proveedor. La excepción es una versión compilada con el [backend opcional](#backend-opcional): las acciones y las alertas activas pasan también por él.

## Por dentro

- TypeScript, React y Vite.
- [Lightweight Charts](https://github.com/tradingview/lightweight-charts), con una capa canvas propia para los dibujos.
- Tests de lógica con Vitest y de navegador con Playwright, ejecutados en CI.

Inspirado en OpenBar (margbug01/OpenBar).

## Fuentes de datos y condiciones

La licencia de este repositorio cubre el código, **no los datos ni los servicios de terceros**. Quien use o aloje la app debe revisar y cumplir las condiciones de cada uno:

- Binance: velas y ticker de cripto.
- CoinGecko: datos de mercado del screener.
- Twelve Data: velas y búsqueda de acciones de EE. UU. La clave es personal y no debe compartirse.
- Alpha Vantage: cierres de Toronto, solo si guardas su clave, que también es personal.
- EODHD: cierres diarios de Suiza y otros nueve mercados y cotización de Toronto en Android, solo si guardas su clave, que también es personal.
- MansaAPI: precios de las bolsas africanas, solo si guardas su clave, que también es personal. Atribución obligatoria: «Data by MansaAPI».
- J-Quants: velas diarias de Japón, solo con tu propia clave; sus condiciones no permiten enseñar los datos a terceros.
- TradingView: widget del mercado español (URL no documentada, puede dejar de funcionar) y la librería Lightweight Charts (Apache-2.0; conserva la atribución del pie).
- Google: inicio de sesión y Drive, solo si se configura la sincronización.

Los datos, ratings y alertas son orientativos y no son una recomendación de inversión.

Qué datos salen del dispositivo y con qué condiciones: [PRIVACY.md](PRIVACY.md).

## App Android y actualizaciones

La app es la misma web empaquetada con Capacitor (`android/`). Al abrirse comprueba la
última release de GitHub y, si hay una versión nueva, avisa, descarga el APK y abre el
instalador de Android (la confirmación final siempre la da el usuario).

Para publicar una versión se crea una etiqueta `v1.2` (o se lanza a mano el workflow
«Release APK»): compila el APK firmado y lo sube a GitHub Releases. La firma sale de
los secretos `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`
y `ANDROID_KEY_PASSWORD`. Tiene que ser la misma clave con la que se firmó el APK ya
instalado —la debug de `~/.android/debug.keystore`— o Android obligará a desinstalar
antes de actualizar. El `versionCode` se deriva de la versión (1.2 → 10200).

## SEO

Al compilar con `VITE_SITE_URL` (la URL pública, con HTTPS) se añaden la URL canónica, la imagen para compartir y `sitemap.xml`. Sin ella solo se genera un `robots.txt` que permite indexar.

## Scripts

```
npm run dev      # servidor de desarrollo
npm test         # tests (Vitest)
npm run build    # tsc + build estático en dist/
npm run verify   # typecheck + tests + build
npm run e2e      # tests de navegador (Playwright)
```

## Sincronización con Google Drive (opcional)

Sin configurar nada, la app funciona igual: en «Ajustes», el apartado «Cuenta de Google» indica que la sincronización no está disponible y no ofrece el acceso. Para activarlo:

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

**En la web solo avisan con la pestaña abierta**, también con el backend opcional, que no envía avisos push. La app de Android, además, comprueba las alertas en segundo plano y envía una notificación:

- Como mucho una vez cada 15 minutos, y Android puede retrasarlo para ahorrar batería. Si el precio cruza el nivel y vuelve entre dos lecturas, no hay aviso.
- Hace falta conceder el permiso de notificaciones y tener conexión.
- Las de acciones de EE. UU. necesitan tu clave de Twelve Data, gastan su cuota y solo se miran con la bolsa abierta.
- Las de Toronto necesitan tu clave de EODHD; con su cupo de 20 consultas al día y el retraso de los datos, el aviso puede llegar tarde o no llegar.

- Se crean desde el panel "Alertas" (barra derecha) escribiendo un nivel. La dirección se deduce: por encima del último precio, la alerta salta al subir hasta el nivel; por debajo, al bajar.
- Se evalúan con el precio en vivo (cierre de la última vela recibida), no con el replay.
- Cada alerta se dispara una sola vez y queda marcada como disparada; su línea pasa a punteada gris.
- Avisan cuando el precio alcanza o cruza el nivel, igual en la web y en Android. Si al abrir la página el nivel ya está superado, avisan con la primera lectura.
- En la web el aviso sale solo dentro de la página; no se usan las notificaciones del navegador.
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
- `src/alerts.ts`: alertas de precio (regla de disparo, evaluación y persistencia; lógica pura).
- `src/useAlerts.ts`, `src/Alerts.tsx`: estado, avisos y panel de alertas.
- `src/Chart.tsx`, `src/App.tsx`: interfaz.

## Limitaciones conocidas

- Cripto: solo spot de Binance.
- Acciones: sujetas a los límites de los planes de Twelve Data.
- Los dibujos se pueden mover y reformar arrastrándolos, pero no se puede cambiar su color, grosor ni texto tras crearlos.
- Sin trading, sin Pine.
- Alertas: solo de precio y fuera de la copia de Drive; con la app cerrada solo avisa Android, sin tiempo real (ver "Alertas de precio").
- Sincronización:
  - No hay bloqueo entre leer y escribir en Drive: dos dispositivos sincronizando a la vez pueden pisarse.
  - Gana la marca más alta según el reloj de cada dispositivo; un reloj muy adelantado ganaría siempre.
  - Los dibujos creados antes de existir la sincronización, de un símbolo que no esté en la watchlist ni sea el actual, no se suben hasta que se editen.
  - Los ajustes (símbolo, intervalo, indicadores y watchlist) comparten una sola marca: si dos dispositivos los cambian por separado, gana uno entero y se pierde el cambio del otro. Sincronizar también puede cambiar el símbolo o el intervalo que estás viendo.
  - El flujo real de login con Google no está cubierto por los tests automáticos (solo el cliente contra un Drive simulado).

## Licencia

[MIT](LICENSE).

## Backend opcional

Con `VITE_API_URL` al compilar, las acciones se piden primero al backend (`services/api`) y, si falla, se usa la clave propia del usuario (BYOK). La API no pide token; limita las peticiones [por IP](services/api/README.md#acceso-y-límites). Alojar el backend no da derecho a redistribuir datos: mira las [claves y licencias](services/api/README.md#claves-de-proveedor-y-licencias). Cripto va siempre directa a Binance. En Android, la URL pasa a los widgets y a las alertas nativas, que la usan para las acciones de EE. UU. con la misma reserva; las acciones de Toronto siguen yendo directas desde el móvil. Para la APK la URL tiene que ser HTTPS. Las alertas se evalúan solo en el dispositivo: el servidor no las guarda ni necesita base de datos.
