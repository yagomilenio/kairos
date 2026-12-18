# Kline Web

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

## Scripts

```
npm install
npm run dev      # servidor de desarrollo
npm test         # tests (Vitest)
npm run build    # tsc + build estático en dist/
```

## Estructura

- `src/indicators.ts`: fórmulas de indicadores.
- `src/binance.ts`: REST, WebSocket y fusión de velas.
- `src/drawings.ts`: modelo de dibujos, mapeo tiempo/índice, historial y persistencia.
- `src/replay.ts`, `src/settings.ts`: lógica de replay y ajustes.
- `src/Chart.tsx`, `src/App.tsx`: interfaz.

## Limitaciones conocidas

- Solo spot de Binance.
- Los dibujos no se pueden arrastrar ni editar tras crearlos (solo seleccionar y borrar).
- Sin alertas, sin trading, sin Pine.
