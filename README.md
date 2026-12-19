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
- Alertas de precio por símbolo (cruce por encima o por debajo de un nivel), con línea en el gráfico y aviso del navegador. Ver "Alertas de precio" más abajo.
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

- Solo spot de Binance; sin datos de renta variable ni analizador de acciones (ver Hoja de ruta).
- Los dibujos se pueden mover y reformar arrastrándolos, pero no se puede cambiar su color, grosor ni texto tras crearlos.
- Sin trading, sin Pine.
- Alertas: solo con la pestaña abierta, solo de precio, y fuera de la copia de Drive (ver "Alertas de precio").
- Sincronización:
  - No hay bloqueo entre leer y escribir en Drive: dos dispositivos sincronizando a la vez pueden pisarse.
  - Gana la marca más alta según el reloj de cada dispositivo; un reloj muy adelantado ganaría siempre.
  - Los dibujos creados antes de existir la sincronización, de un símbolo que no esté en la watchlist ni sea el actual, no se suben hasta que se editen.
  - Los ajustes (símbolo, intervalo, indicadores y watchlist) comparten una sola marca: si dos dispositivos los cambian por separado, gana uno entero y se pierde el cambio del otro. Sincronizar también puede cambiar el símbolo o el intervalo que estás viendo.
  - El flujo real de login con Google no está cubierto por los tests automáticos (solo el cliente contra un Drive simulado).

## Hoja de ruta

Funciones previstas. Nada de lo descrito aquí existe todavía en el código.

### Analizador de acciones (tabla con columnas configurables)

Pantalla de tabla para explorar un universo de acciones, con vistas por pestañas y columnas elegibles. La referencia es una captura de un analizador de acciones del mercado español (228 resultados), aportada el 2026-12-19 y no incluida en el repositorio. "Lo que muestra la referencia" describe solo lo visible en esa captura; "Propuesta" es diseño nuestro y no sale en ella.

#### Lo que muestra la referencia

**Cabecera y vistas**

- Selector de módulo ("Analizador de acciones"), título de la vista activa con desplegable ("Todas las acciones"), deshacer/rehacer y botón de ajustes.
- Chips de vistas predefinidas, en este orden: Todas las acciones, Más capitalizadas, Mayores ingresos netos, Máxima liquidez, "Cerca de nuevos máximos e inf…", "Acciones tecnológicas de creci…", "Acciones con gran eficiencia de…", "Acciones de baja capitalización…", "Reducción de la deuda y creci…", Príncipes de los dividendos y un desplegable "Más". Cinco nombres salen cortados en la captura y los criterios de cada vista no se ven: hay que definirlos.

**Barra de filtros**

- Botón "IA" (qué hace no se ve; fuera de alcance, no se implementa), selector de mercado (España), selector de lista de seguimiento, "Añadir filtro" y menú "…".

**Pestañas de columnas**

- Resumen (activa), Rendimiento, Datos técnicos, Horario ampliado, Previsiones, Valoración, Dividendos, Rentabilidad, Cuenta de resultados, Balance de situación, Flujo de efectivo, Por acción. Cada una presenta un conjunto distinto de columnas.
- A la izquierda, un selector de disposición ("Tabla"). A la derecha, intervalo de refresco ("1m") con botón de refresco y desplegable, y botón de pantalla completa.

**Tabla, pestaña Resumen**

- Cabecera con buscador de símbolo y contador de resultados (228). Orden activo por capitalización, descendente.
- Columnas: Símbolo (logo, ticker en etiqueta, nombre y una "D" naranja junto al nombre), Precio, Cbo %, Vol., Vol. rel., Cap. de mercado, P/E (la captura la rotula "P/B"), BPA dil. TTM, Crecimiento BPA dil. TTM YoY, Rendimiento del dividendo % TTM, Sector y Calificación de los analistas.
- Formato: coma decimal, divisa en pequeño tras el importe, sufijos K/M/B en volumen y capitalización, verde/rojo en las variaciones, "—" cuando no hay dato, y la calificación con icono y texto (Compra, Neutral).
- Decidido: la columna "P/B" de la captura se documenta como P/E (precio/beneficio), porque sus valores (28,01 en la primera fila) encajan con eso. La "D" naranja indica datos con retraso (según el autor de la captura). Por confirmar: las primeras filas tapan la columna de calificación con el panel abierto, así que no se ve si allí también hay valor.

**Panel "Columnas"** (botón "+" al final de la cabecera)

Buscador y ocho categorías con un número a la derecha, que se interpreta como las columnas disponibles en cada una (no comprobado). Suman 259; no se sabe si una columna puede estar en varias categorías. La captura no muestra cómo se elige una columna dentro de una categoría.

| Categoría | Columnas |
| --- | --- |
| Información del valor | 26 |
| Datos de mercado | 37 |
| Datos técnicos | 39 |
| Información financiera | 47 |
| Valoración | 24 |
| Crecimiento | 9 |
| Márgenes | 69 |
| Dividendos | 8 |

#### Propuesta (no sale en la referencia)

- Registro declarativo de columnas (id, categoría, etiqueta, tipo, formato, extractor, ordenable). La lógica pura va en `src/screener.ts`: ordenación, filtros, formato es-ES, selección de columnas y persistencia, con tests en Vitest.
- Componente `src/Screener.tsx` con tabla virtualizada, porque el universo puede superar el millar de filas.
- Columnas visibles y orden por pestaña, orden de la tabla y vista activa en `localStorage` (claves `kairos:screener:...`). Decidir si entran en la copia de Drive.
- Ordenar por cualquier columna, buscar por símbolo, filtros por columna y vistas guardadas por el usuario además de las predefinidas.
- Abrir un valor de la tabla en el gráfico y añadirlo a la watchlist.
- Tests e2e con datos simulados, como el resto.

#### Datos y decisiones abiertas

- Decidido: cada usuario aporta su propia clave gratuita de un proveedor de renta variable (Finnhub, Twelve Data u otro), guardada en `localStorage`. Así la web sigue siendo estática y la clave no sale del navegador del usuario. Falta elegir proveedor y comprobar su CORS, límites y condiciones de uso.
- No hay fuente de datos de renta variable: Binance solo ofrece cripto. Hace falta un proveedor para precio, volumen, capitalización, fundamentales, previsiones y calificaciones de analistas.
- La app es una web estática sin backend. Un proveedor solo sirve tal cual si admite llamadas desde el navegador (CORS) y su clave no es secreta; si no, haría falta un proxy y se rompería esa restricción.
- Los datos fundamentales y las calificaciones suelen ser de pago o tener límites y condiciones de uso. Revisarlo antes de elegir proveedor.
- ¿Una sola fuente para todo o varias? La referencia marca con una "D" los datos con retraso: decidir si la app admite datos diferidos y cómo los señala.
- ¿Otros mercados además de España, y varios a la vez?
- Decidido: el botón "IA" de la referencia queda fuera de alcance, porque esta app no tiene backend ni servicio de IA.
- ¿Frecuencia de refresco por defecto y coste en peticiones?
