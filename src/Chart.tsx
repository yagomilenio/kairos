import { tr } from './i18n';
import { useEffect, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  BaselineSeries,
  CandlestickSeries,
  ColorType,
  HistogramSeries,
  LineSeries,
  LineStyle,
  createChart,
  createTextWatermark,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type Logical,
  type SeriesType,
  type UTCTimestamp,
} from 'lightweight-charts';
import { baselinePrice, displayBars, INITIAL_VISIBLE_BARS, priceScaleMargins, subPaneLabels, type ChartType } from './chartTypes';
import { adx, atr, bollinger, cci, ema, kdj, macd, momentum, rsi, sma, stochastic, williamsR, type Candle, type Series } from './indicators';
import type { PriceAlert } from './alerts';
import { mergeLayers } from './export';
import {
  fibPrices,
  indexToTime,
  newDrawing,
  measureLabel,
  POINTS_NEEDED,
  timeToIndex,
  type Anchor,
  type Drawing,
  type DrawingKind,
  type Pt,
} from './drawings';
import { axisPrice, fixed, LOCALE } from './format';
import {
  ANCHOR_TOLERANCE_PX,
  HIT_TOLERANCE_PX,
  TOUCH_ANCHOR_TOLERANCE_PX,
  TOUCH_HIT_TOLERANCE_PX,
  TOUCH_DRAG_THRESHOLD_PX,
  selectionAt,
  hitAnchor,
  hitTest,
  moveAnchor,
  translateDrawing,
  type Projector,
} from './drawing-edit';
import type { IndicatorToggles } from './settings';

export type Tool = 'cursor' | DrawingKind;

interface Props {
  bars: Candle[];
  ivMs: number;
  indicators: IndicatorToggles;
  chartType: ChartType;
  drawings: Drawing[];
  alerts?: PriceAlert[];
  selectedId: string | null;
  tool: Tool;
  /** Los dibujos se ven, pero no se pueden arrastrar. */
  readOnly?: boolean;
  onCreate: (d: Drawing) => void;
  onSelect: (id: string | null) => void;
  /** Un dibujo ya existente ha cambiado de forma o de sitio (una llamada por arrastre). */
  onEdit: (d: Drawing) => void;
  onNeedOlder: () => void;
  /** Si se pasa, Chart deja aquí una función que devuelve el gráfico con sus dibujos como un canvas (null si aún no está listo). */
  captureRef?: { current: (() => HTMLCanvasElement | null) | null };
}

const toSec = (ms: number) => (ms / 1000) as UTCTimestamp;

const lineData = (times: number[], vals: Series) =>
  vals.flatMap((v, i) => (v === null ? [] : [{ time: toSec(times[i]), value: v }]));

/** Píxeles que hay que mover el ratón antes de que un clic se considere arrastre. */
const DRAG_THRESHOLD_PX = 3;

interface DragState {
  original: Drawing;
  current: Drawing;
  /** Índice del anclaje que se arrastra, o null si se mueve el dibujo entero. */
  anchor: number | null;
  start: Anchor;
  startPt: Pt;
  moved: boolean;
  /** Dedo o puntero que arrastra; los demás se ignoran. */
  pointerId: number;
  /** Con el dedo, píxel de partida del anclaje: se desplaza lo que se desplace el dedo, esté donde esté. */
  base: Pt | null;
}

/** El deslizamiento vertical con el dedo se deja a la página; el resto de gestos, al gráfico. */
const TOUCH_SCROLL = { mouseWheel: true, pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: false };

const UP = '#26a69a';
const DOWN = '#ef5350';
/** Tinta del tema claro: línea y área en negro; velas, barras y volumen van en verde/rojo. */
const INK = '#111111';
const PAPER = '#ffffff';
const LINE = INK;

/** Crea la serie principal que corresponde al tipo de gráfico. */
function addMainSeries(chart: IChartApi, type: ChartType): ISeriesApi<SeriesType> {
  switch (type) {
    case 'bars':
      return chart.addSeries(BarSeries, { upColor: UP, downColor: DOWN });
    case 'line':
      return chart.addSeries(LineSeries, { color: LINE, lineWidth: 2 });
    case 'area':
      return chart.addSeries(AreaSeries, {
        lineColor: LINE,
        topColor: 'rgba(17, 17, 17, 0.14)',
        bottomColor: 'rgba(17, 17, 17, 0)',
      });
    case 'baseline':
      return chart.addSeries(BaselineSeries, {
        topLineColor: UP,
        topFillColor1: 'rgba(38, 166, 154, 0.3)',
        topFillColor2: 'rgba(38, 166, 154, 0.04)',
        bottomLineColor: DOWN,
        bottomFillColor1: 'rgba(239, 83, 80, 0.04)',
        bottomFillColor2: 'rgba(239, 83, 80, 0.3)',
      });
    case 'candles':
    case 'heikin':
      return chart.addSeries(CandlestickSeries, {
        upColor: UP,
        downColor: DOWN,
        wickUpColor: UP,
        wickDownColor: DOWN,
        borderVisible: false,
      });
  }
}

/** Datos de la serie principal según el tipo (Heikin Ashi se transforma aquí; los indicadores no). */
function mainData(type: ChartType, bars: Candle[]): unknown[] {
  const src = displayBars(type, bars);
  if (type === 'line' || type === 'area' || type === 'baseline') {
    return src.map((b) => ({ time: toSec(b.time), value: b.close }));
  }
  return src.map((b) => ({ time: toSec(b.time), open: b.open, high: b.high, low: b.low, close: b.close }));
}

export function Chart(props: Props) {
  const propsRef = useRef(props);
  propsRef.current = props;
  const coarse = window.matchMedia('(pointer: coarse)').matches;

  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const chartRef = useRef<IChartApi | null>(null);
  const candleRef = useRef<ISeriesApi<SeriesType> | null>(null);
  const applyRef = useRef<((bars: Candle[]) => void) | null>(null);
  const timesRef = useRef<number[]>([]);
  const firstRef = useRef<number | null>(null);
  const pendingRef = useRef<Anchor | null>(null);
  const hoverRef = useRef<Anchor | null>(null);
  /** Con el dedo no se dibuja donde se toca: se arrastra esta cruz y un toque fija el punto en ella. */
  const aimRef = useRef<Pt | null>(null);
  const gestureRef = useRef<{ id: number; from: Pt; aim: Pt; moved: boolean } | null>(null);
  const redrawRef = useRef<() => void>(() => {});
  const dragRef = useRef<DragState | null>(null);
  const lastDragEnd = useRef(0);
  /** Dibujo que se ha tocado con el dedo: se mueve con la cruz arrastrando desde cualquier sitio. */
  const [editing, setEditing] = useState<string | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const activeRef = useRef<{ id: string; anchor: number } | null>(null);
  const hideAimRef = useRef(false);

  const activeAnchor = (d: Drawing) => (activeRef.current?.id === d.id ? activeRef.current.anchor : d.points.length - 1);

  /* ---------- conversión ancla <-> píxel (solo leen refs) ---------- */

  const toPx = (a: Anchor): Pt | null => {
    const chart = chartRef.current;
    const candle = candleRef.current;
    if (!chart || !candle) return null;
    const idx = timeToIndex(timesRef.current, propsRef.current.ivMs, a.t);
    const x = chart.timeScale().logicalToCoordinate(idx as Logical);
    const y = candle.priceToCoordinate(a.p);
    return x === null || y === null ? null : { x, y };
  };

  const fromPx = (pt: Pt): Anchor | null => {
    const chart = chartRef.current;
    const candle = candleRef.current;
    if (!chart || !candle || timesRef.current.length === 0) return null;
    const idx = chart.timeScale().coordinateToLogical(pt.x);
    const price = candle.coordinateToPrice(pt.y);
    if (idx === null || price === null) return null;
    return { t: indexToTime(timesRef.current, propsRef.current.ivMs, Math.round(idx)), p: price };
  };

  /* ---------- hit-testing (la lógica pura vive en drawing-edit.ts) ---------- */

  const projector: Projector = {
    toPx,
    priceToY: (price) => candleRef.current?.priceToCoordinate(price) ?? null,
    textWidth: (text) => {
      const ctx = canvasRef.current?.getContext('2d');
      if (!ctx) return text.length * 7;
      ctx.save();
      ctx.font = '13px sans-serif';
      const w = ctx.measureText(text).width;
      ctx.restore();
      return w;
    },
  };

  // Tipo del último puntero que ha pulsado: el clic del gráfico no lo trae.
  const touchRef = useRef(false);
  const hit = (pt: Pt): string | null => hitTest(propsRef.current.drawings, pt, projector, touchRef.current ? TOUCH_HIT_TOLERANCE_PX : HIT_TOLERANCE_PX);

  /* ---------- dibujo en el canvas ---------- */

  const plotSize = () => {
    const cv = canvasRef.current;
    const chart = chartRef.current;
    if (!cv || !chart) return { w: 0, h: 0 };
    return { w: cv.clientWidth - chart.priceScale('right').width(), h: chart.panes()[0]?.getHeight() ?? cv.clientHeight };
  };

  const centre = (): Pt => {
    const { w, h } = plotSize();
    return { x: w / 2, y: h / 2 };
  };

  const drawAim = (ctx: CanvasRenderingContext2D, aim: Pt, w: number, h: number) => {
    const a = fromPx(aim);
    // donde caerá el punto de verdad: el tiempo se ajusta a la vela
    const q = (a && toPx(a)) ?? aim;
    ctx.save();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(q.x, q.y, 6, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, q.y);
    ctx.lineTo(w, q.y);
    ctx.moveTo(q.x, 0);
    ctx.lineTo(q.x, h);
    ctx.stroke();
    if (a) {
      const axis = chartRef.current?.priceScale('right').width() ?? 0;
      ctx.fillStyle = INK;
      ctx.fillRect(w, q.y - 9, axis, 18);
      ctx.fillStyle = PAPER;
      ctx.font = '11px sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(axisPrice(a.p), w + 4, q.y);
    }
    ctx.restore();
  };

  const drawOne = (ctx: CanvasRenderingContext2D, d: Drawing, selected: boolean, w: number, h: number) => {
    const pts = d.points.map(toPx);
    if (pts.some((q) => q === null)) return;
    const P = pts as Pt[];
    ctx.strokeStyle = d.style.color;
    ctx.fillStyle = d.style.color;
    ctx.lineWidth = d.style.width + (selected ? 1 : 0);
    ctx.beginPath();
    switch (d.kind) {
      case 'trend':
        ctx.moveTo(P[0].x, P[0].y);
        ctx.lineTo(P[1].x, P[1].y);
        ctx.stroke();
        break;
      case 'arrow': {
        const ang = Math.atan2(P[1].y - P[0].y, P[1].x - P[0].x);
        ctx.moveTo(P[0].x, P[0].y);
        ctx.lineTo(P[1].x, P[1].y);
        for (const side of [-1, 1]) {
          ctx.moveTo(P[1].x, P[1].y);
          ctx.lineTo(P[1].x - 10 * Math.cos(ang + side * 0.45), P[1].y - 10 * Math.sin(ang + side * 0.45));
        }
        ctx.stroke();
        break;
      }
      case 'extended': {
        const dx = P[1].x - P[0].x;
        const dy = P[1].y - P[0].y;
        const len = Math.hypot(dx, dy);
        if (len === 0) break;
        // debe cubrir el lienzo aunque los anclajes queden fuera de la vista
        const k = (w + h + Math.abs(P[0].x) + Math.abs(P[0].y)) / len;
        ctx.moveTo(P[0].x - dx * k, P[0].y - dy * k);
        ctx.lineTo(P[0].x + dx * k, P[0].y + dy * k);
        ctx.stroke();
        break;
      }
      case 'measure': {
        const x = Math.min(P[0].x, P[1].x);
        const y = Math.min(P[0].y, P[1].y);
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x, y, Math.abs(P[1].x - P[0].x), Math.abs(P[1].y - P[0].y));
        ctx.globalAlpha = 1;
        ctx.moveTo(P[0].x, P[0].y);
        ctx.lineTo(P[1].x, P[1].y);
        ctx.stroke();
        ctx.font = '11px sans-serif';
        ctx.fillText(measureLabel(d.points[0], d.points[1]), x + 4, y - 4);
        break;
      }
      case 'ray': {
        const dx = P[1].x - P[0].x;
        const dy = P[1].y - P[0].y;
        const len = Math.hypot(dx, dy);
        if (len === 0) break;
        const k = ((w + h) * 2) / len;
        ctx.moveTo(P[0].x, P[0].y);
        ctx.lineTo(P[0].x + dx * k, P[0].y + dy * k);
        ctx.stroke();
        break;
      }
      case 'hline':
        ctx.moveTo(0, P[0].y);
        ctx.lineTo(w, P[0].y);
        ctx.stroke();
        break;
      case 'vline':
        ctx.moveTo(P[0].x, 0);
        ctx.lineTo(P[0].x, h);
        ctx.stroke();
        break;
      case 'rect': {
        const x = Math.min(P[0].x, P[1].x);
        const y = Math.min(P[0].y, P[1].y);
        const rw = Math.abs(P[1].x - P[0].x);
        const rh = Math.abs(P[1].y - P[0].y);
        ctx.globalAlpha = 0.12;
        ctx.fillRect(x, y, rw, rh);
        ctx.globalAlpha = 1;
        ctx.strokeRect(x, y, rw, rh);
        break;
      }
      case 'fib': {
        const x0 = Math.min(P[0].x, P[1].x);
        const x1 = Math.max(P[0].x, P[1].x);
        ctx.font = '11px sans-serif';
        for (const { level, price } of fibPrices(d.points[0], d.points[1])) {
          const y = candleRef.current?.priceToCoordinate(price);
          if (y == null) continue;
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x1, y);
          ctx.stroke();
          ctx.fillText(`${fixed(level * 100, 1)}%  ${fixed(price, 2)}`, x0 + 4, y - 3);
        }
        break;
      }
      case 'text':
        ctx.font = '13px sans-serif';
        ctx.fillText(d.text ?? tr('Texto', 'Text'), P[0].x, P[0].y);
        break;
    }
    if (selected) {
      ctx.fillStyle = PAPER;
      for (const q of P) {
        ctx.beginPath();
        ctx.arc(q.x, q.y, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  };

  const draw = () => {
    const cv = canvasRef.current;
    const chart = chartRef.current;
    if (!cv || !chart || !candleRef.current) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth;
    const h = cv.clientHeight;
    const bw = Math.round(w * dpr);
    const bh = Math.round(h * dpr);
    if (cv.width !== bw || cv.height !== bh) {
      cv.width = bw;
      cv.height = bh;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const { w: plotW, h: plotH } = plotSize();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, plotW, plotH);
    ctx.clip();
    const p = propsRef.current;
    const drag = dragRef.current;
    for (const d of p.drawings) {
      const shown = drag && drag.current.id === d.id ? drag.current : d;
      drawOne(ctx, shown, d.id === p.selectedId, plotW, plotH);
    }
    const pend = pendingRef.current;
    const hov = hoverRef.current;
    const tool = p.tool;
    if (pend && hov && tool !== 'cursor') {
      ctx.globalAlpha = 0.7;
      drawOne(ctx, newDrawing(tool, [pend, hov]), false, plotW, plotH);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (hideAimRef.current) return;
    if (tool !== 'cursor') {
      if (aimRef.current) drawAim(ctx, aimRef.current, plotW, plotH);
      return;
    }
    const edited = !p.readOnly && editingRef.current === p.selectedId ? p.drawings.find((d) => d.id === p.selectedId) : undefined;
    if (!edited) return;
    const shown = drag && drag.current.id === edited.id ? drag.current : edited;
    const q = toPx(shown.points[activeAnchor(shown)]);
    if (q) drawAim(ctx, { x: Math.min(plotW, Math.max(0, q.x)), y: Math.min(plotH, Math.max(0, q.y)) }, plotW, plotH);
  };
  redrawRef.current = draw;

  if (props.captureRef) {
    props.captureRef.current = () => {
      const chart = chartRef.current;
      const overlay = canvasRef.current;
      if (!chart || !overlay) return null;
      hideAimRef.current = true; // la cruz no sale en la imagen
      draw(); // asegura que el canvas de dibujos está al día
      const image = mergeLayers([chart.takeScreenshot(), overlay]);
      hideAimRef.current = false;
      draw();
      return image;
    };
  }

  /* ---------- creación del gráfico ---------- */

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const chart = createChart(host, {
      autoSize: true,
      handleScroll: TOUCH_SCROLL,
      // Sin el logo: el aviso NOTICE y el enlace a tradingview.com van en el pie (App.tsx). No quitar uno sin el otro.
      layout: { attributionLogo: false, background: { type: ColorType.Solid, color: PAPER }, textColor: '#6b6b6b' },
      grid: { vertLines: { visible: false }, horzLines: { color: '#f0f0f0' } },
      timeScale: { timeVisible: true, rightOffset: 5, borderColor: '#e6e6e6' },
      // Sin fijar el idioma, las fechas del eje salen en el del navegador («Dec») y los precios con punto.
      localization: { locale: LOCALE, priceFormatter: axisPrice, percentageFormatter: (v: number) => `${fixed(v, 2)}%` },
      rightPriceScale: { borderColor: '#e6e6e6' },
    });
    chartRef.current = chart;

    const redraw = () => redrawRef.current();
    const onRange = (r: { from: number } | null) => {
      redraw();
      if (r && r.from < 20) propsRef.current.onNeedOlder();
    };
    const onClick = (param: { point?: { x: number; y: number } }) => {
      if (propsRef.current.tool !== 'cursor') return;
      if (performance.now() - lastDragEnd.current < 300) return; // el clic que cierra un arrastre no cambia la selección
      const { drawings, selectedId, onSelect } = propsRef.current;
      const id = param.point ? selectionAt(drawings, selectedId ?? null, { x: param.point.x, y: param.point.y }, projector, touchRef.current) : null;
      setEditing(touchRef.current ? id : null);
      onSelect(id);
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(onRange);
    chart.subscribeCrosshairMove(redraw);
    chart.subscribeClick(onClick);
    const ro = new ResizeObserver(redraw);
    ro.observe(host);
    host.addEventListener('wheel', redraw, { passive: true });
    host.addEventListener('pointerup', redraw);

    return () => {
      ro.disconnect();
      host.removeEventListener('wheel', redraw);
      host.removeEventListener('pointerup', redraw);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(onRange);
      chart.unsubscribeCrosshairMove(redraw);
      chart.unsubscribeClick(onClick);
      chart.remove();
      chartRef.current = null;
      candleRef.current = null;
    };
  }, []);

  /* ---------- serie principal (se recrea al cambiar el tipo de gráfico) ---------- */

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const s = addMainSeries(chart, props.chartType);
    candleRef.current = s;
    return () => {
      try {
        chart.removeSeries(s);
      } catch {
        /* el gráfico ya se ha destruido */
      }
      if (candleRef.current === s) candleRef.current = null;
    };
  }, [props.chartType]);

  /* ---------- escala de precios con el dedo ---------- */

  // La librería también aplica vertTouchDrag al eje de precios: se activa solo mientras se toca el eje.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const vertDrag = (on: boolean) => chartRef.current?.applyOptions({ handleScroll: { ...TOUCH_SCROLL, vertTouchDrag: on } });
    const onStart = (e: TouchEvent) => {
      const chart = chartRef.current;
      if (!chart || e.touches.length !== 1) return;
      const x = e.touches[0].clientX - host.getBoundingClientRect().left;
      if (x >= host.clientWidth - chart.priceScale('right').width()) vertDrag(true);
    };
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length === 0) vertDrag(false);
    };
    host.addEventListener('touchstart', onStart, { capture: true, passive: true });
    host.addEventListener('touchend', onEnd);
    host.addEventListener('touchcancel', onEnd);
    return () => {
      host.removeEventListener('touchstart', onStart, { capture: true });
      host.removeEventListener('touchend', onEnd);
      host.removeEventListener('touchcancel', onEnd);
    };
  }, []);

  /* ---------- mover dibujos y arrastrar anclajes (solo con la herramienta cursor) ---------- */

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const setNavigation = (on: boolean) => chartRef.current?.applyOptions({ handleScroll: on ? TOUCH_SCROLL : false, handleScale: on });

    const local = (e: PointerEvent): Pt => {
      const r = host.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    // solo la zona de velas: ni el eje de precios ni el de tiempo
    const inPlot = (pt: Pt): boolean => {
      const chart = chartRef.current;
      if (!chart) return false;
      const plotW = host.clientWidth - chart.priceScale('right').width();
      const plotH = chart.panes()[0]?.getHeight() ?? host.clientHeight;
      return pt.x >= 0 && pt.y >= 0 && pt.x <= plotW && pt.y <= plotH;
    };

    function finish(commit: boolean) {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      setNavigation(true);
      if (drag.moved) lastDragEnd.current = performance.now();
      const changed = JSON.stringify(drag.current) !== JSON.stringify(drag.original);
      if (commit && drag.moved && changed) propsRef.current.onEdit(drag.current);
      else redrawRef.current();
    }

    function onMove(e: PointerEvent) {
      const drag = dragRef.current;
      if (!drag || e.pointerId !== drag.pointerId) return;
      let pt = local(e);
      if (!drag.moved && Math.hypot(pt.x - drag.startPt.x, pt.y - drag.startPt.y) < (touchRef.current ? TOUCH_DRAG_THRESHOLD_PX : DRAG_THRESHOLD_PX)) return;
      if (drag.base) pt = { x: drag.base.x + pt.x - drag.startPt.x, y: drag.base.y + pt.y - drag.startPt.y };
      const a = fromPx(pt);
      if (!a) return;
      drag.moved = true;
      // siempre se parte del original: el resultado solo depende de la posición actual
      drag.current =
        drag.anchor === null
          ? translateDrawing(drag.original, a.t - drag.start.t, a.p - drag.start.p)
          : moveAnchor(drag.original, drag.anchor, a);
      redrawRef.current();
    }

    function onUp(e: PointerEvent) {
      if (e.pointerId === dragRef.current?.pointerId) finish(true);
    }

    function onCancel(e: PointerEvent) {
      if (e.pointerId === dragRef.current?.pointerId) finish(false);
    }

    const onDown = (e: PointerEvent) => {
      touchRef.current = e.pointerType === 'touch';
      lastDragEnd.current = 0; // una pulsación nueva no es el clic que cierra el arrastre anterior
      const p = propsRef.current;
      if (p.readOnly || e.button !== 0 || p.tool !== 'cursor' || dragRef.current) return;
      const pt = local(e);
      if (!inPlot(pt)) return;

      let target: Drawing | undefined;
      let anchor: number | null = null;
      const sel = p.drawings.find((d) => d.id === p.selectedId);
      if (sel) {
        anchor = hitAnchor(sel, pt, projector, touchRef.current ? TOUCH_ANCHOR_TOLERANCE_PX : ANCHOR_TOLERANCE_PX);
        if (anchor !== null) target = sel;
      }
      const touch = touchRef.current;
      if (!target) {
        const id = hit(pt);
        target = id === null ? undefined : p.drawings.find((d) => d.id === id);
      }
      // con el dedo, el dibujo tocado se mueve desde cualquier sitio, sin taparlo
      if (!target && touch && sel && editingRef.current === sel.id) {
        target = sel;
        anchor = activeAnchor(sel);
      }
      if (!target) return; // fuera de todo dibujo: el gráfico hace pan/zoom con normalidad
      const start = fromPx(pt);
      if (!start) return;

      if (touch && anchor !== null) activeRef.current = { id: target.id, anchor };
      setEditing(touch ? target.id : null);
      const base = touch && anchor !== null ? toPx(target.points[anchor]) : null;
      dragRef.current = { original: target, current: target, anchor, start, startPt: pt, moved: false, pointerId: e.pointerId, base };
      setNavigation(false);
      if (p.selectedId !== target.id) p.onSelect(target.id);
      e.preventDefault();
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onCancel);
    };

    // mientras se arrastra un dibujo, el dedo no debe desplazar la página
    const onTouchMove = (e: TouchEvent) => {
      if (dragRef.current) e.preventDefault();
    };

    host.addEventListener('pointerdown', onDown, true);
    host.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    return () => {
      host.removeEventListener('pointerdown', onDown, true);
      host.removeEventListener('touchmove', onTouchMove, true);
      finish(false);
    };
  }, []);

  /* ---------- series de indicadores (se recrean al cambiar los toggles) ---------- */

  useEffect(() => {
    const chart = chartRef.current;
    if (!chart) return;
    const ind = props.indicators;
    const remove: (() => void)[] = [];
    const fns: ((bars: Candle[]) => void)[] = [];

    const addLine = (color: string, pane: number, width: 1 | 2 = 1) => {
      const s = chart.addSeries(LineSeries, { color, lineWidth: width, priceLineVisible: false, lastValueVisible: false }, pane);
      remove.push(() => chart.removeSeries(s));
      return s;
    };
    const addHist = (pane: number, overlay: boolean) => {
      const s = chart.addSeries(
        HistogramSeries,
        overlay ? { priceFormat: { type: 'volume' }, priceScaleId: 'vol', lastValueVisible: false, priceLineVisible: false } : { lastValueVisible: false, priceLineVisible: false },
        pane,
      );
      remove.push(() => chart.removeSeries(s));
      return s;
    };

    if (ind.sma20) {
      const s = addLine('#f5a623', 0);
      fns.push((b) => s.setData(lineData(b.map((x) => x.time), sma(b.map((x) => x.close), 20))));
    }
    if (ind.ema50) {
      const s = addLine('#42a5f5', 0);
      fns.push((b) => s.setData(lineData(b.map((x) => x.time), ema(b.map((x) => x.close), 50))));
    }
    if (ind.boll) {
      const m = addLine('#ab47bc', 0);
      const u = addLine('#7e57c2', 0);
      const l = addLine('#7e57c2', 0);
      fns.push((b) => {
        const t = b.map((x) => x.time);
        const r = bollinger(b.map((x) => x.close), 20, 2);
        m.setData(lineData(t, r.mid));
        u.setData(lineData(t, r.upper));
        l.setData(lineData(t, r.lower));
      });
    }
    // el histograma de volumen ocupa el 20 % inferior (top 0.8); la escala de precio reserva el 25 % solo si está activo, y los 5 puntos extra dejan un hueco entre velas y volumen
    chart.priceScale('right').applyOptions({ scaleMargins: priceScaleMargins(!!ind.volume) });
    if (ind.volume) {
      const s = addHist(0, true);
      chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.8, bottom: 0 } });
      fns.push((b) =>
        s.setData(
          b.map((x) => ({ time: toSec(x.time), value: x.volume, color: x.close >= x.open ? `${UP}66` : `${DOWN}66` })),
        ),
      );
    }
    let pane = 1;
    if (ind.rsi) {
      const s = addLine('#ab47bc', pane++, 2);
      fns.push((b) => s.setData(lineData(b.map((x) => x.time), rsi(b.map((x) => x.close), 14))));
    }
    if (ind.macd) {
      const p = pane++;
      const h = addHist(p, false);
      const m = addLine('#42a5f5', p);
      const g = addLine('#f5a623', p);
      fns.push((b) => {
        const t = b.map((x) => x.time);
        const r = macd(b.map((x) => x.close));
        h.setData(
          r.hist.flatMap((v, i) =>
            v === null ? [] : [{ time: toSec(t[i]), value: v, color: v >= 0 ? UP : DOWN }],
          ),
        );
        m.setData(lineData(t, r.macd));
        g.setData(lineData(t, r.signal));
      });
    }
    if (ind.kdj) {
      const p = pane++;
      const k = addLine('#f5a623', p);
      const d = addLine('#42a5f5', p);
      const j = addLine('#ab47bc', p);
      fns.push((b) => {
        const t = b.map((x) => x.time);
        const r = kdj(b);
        k.setData(lineData(t, r.k));
        d.setData(lineData(t, r.d));
        j.setData(lineData(t, r.j));
      });
    }

    const single = (on: boolean, color: string, calc: (b: Candle[]) => Series) => {
      if (!on) return;
      const s = addLine(color, pane++, 2);
      fns.push((b) => s.setData(lineData(b.map((x) => x.time), calc(b))));
    };
    single(ind.atr, '#8d6e63', (b) => atr(b, 14));
    single(ind.cci, '#26c6da', (b) => cci(b, 20));
    single(ind.willr, '#ec407a', (b) => williamsR(b, 14));
    single(ind.momentum, '#9ccc65', (b) => momentum(b.map((x) => x.close), 10));
    if (ind.stoch) {
      const p = pane++;
      const k = addLine('#42a5f5', p);
      const d = addLine('#f5a623', p);
      fns.push((b) => {
        const t = b.map((x) => x.time);
        const r = stochastic(b, 14, 3, 3);
        k.setData(lineData(t, r.k));
        d.setData(lineData(t, r.d));
      });
    }
    if (ind.adx) {
      const p = pane++;
      const a = addLine('#f5a623', p, 2);
      const up = addLine(UP, p);
      const down = addLine(DOWN, p);
      fns.push((b) => {
        const t = b.map((x) => x.time);
        const r = adx(b, 14);
        a.setData(lineData(t, r.adx));
        up.setData(lineData(t, r.plusDi));
        down.setData(lineData(t, r.minusDi));
      });
    }

    // el precio pesa el triple que cada panel inferior, y cada uno lleva su nombre
    const panes = chart.panes();
    panes[0]?.setStretchFactor(3);
    const labels = subPaneLabels(ind).flatMap((text, i) => {
      const p = panes[i + 1];
      if (!p) return [];
      p.setStretchFactor(1);
      return [createTextWatermark(p, { horzAlign: 'left', vertAlign: 'top', lines: [{ text, color: '#888888', fontSize: 11 }] })];
    });

    const apply = (bars: Candle[]) => {
      for (const f of fns) f(bars);
    };
    applyRef.current = apply;
    apply(propsRef.current.bars);
    // los paneles y márgenes nuevos se aplican en el siguiente fotograma: redibujar los dibujos después
    requestAnimationFrame(() => requestAnimationFrame(() => redrawRef.current()));

    return () => {
      applyRef.current = null;
      try {
        for (const l of labels) l.detach();
      } catch {
        /* el gráfico ya se ha destruido */
      }
      for (const r of remove) {
        try {
          r();
        } catch {
          /* el gráfico ya se ha destruido */
        }
      }
    };
  }, [props.indicators]);

  /* ---------- datos ---------- */

  useEffect(() => {
    const chart = chartRef.current;
    const candle = candleRef.current;
    if (!chart || !candle) return;
    const bars = props.bars;
    const ts = chart.timeScale();
    const prevFirst = firstRef.current;
    const range = ts.getVisibleLogicalRange();
    const prevCount = timesRef.current.length;

    timesRef.current = bars.map((b) => b.time);
    if (props.chartType === 'baseline') {
      candle.applyOptions({ baseValue: { type: 'price', price: baselinePrice(bars) } } as never);
    }
    candle.setData(mainData(props.chartType, bars) as never);
    // sin velas el eje conservaría los precios del símbolo anterior
    chart.priceScale('right').applyOptions({ visible: bars.length > 0 });
    applyRef.current?.(bars);

    if (bars.length > 0) {
      // la vela en vivo puede llegar antes que el histórico: entonces hay que volver a encuadrar
      if (prevFirst === null || (bars[0].time < prevFirst && prevCount < INITIAL_VISIBLE_BARS)) {
        ts.setVisibleLogicalRange({ from: Math.max(bars.length - INITIAL_VISIBLE_BARS, 0), to: bars.length + 5 });
      } else if (bars[0].time < prevFirst && range) {
        // se han antepuesto barras: desplazar la vista para que no salte
        const added = Math.round(timeToIndex(timesRef.current, props.ivMs, prevFirst));
        ts.setVisibleLogicalRange({ from: range.from + added, to: range.to + added });
      }
    }
    firstRef.current = bars.length > 0 ? bars[0].time : null;
    redrawRef.current();
  }, [props.bars, props.ivMs, props.chartType]);

  /* ---------- líneas de alerta (price lines nativas de la serie de velas) ---------- */

  useEffect(() => {
    const candle = candleRef.current;
    if (!candle) return;
    const lines: IPriceLine[] = (props.alerts ?? []).filter((a) => !a.line).map((a) => {
      const fired = a.firedAt !== null;
      return candle.createPriceLine({
        price: a.price,
        color: fired ? '#5b6573' : a.dir === 'above' ? UP : DOWN,
        lineWidth: 1,
        lineStyle: fired ? LineStyle.Dotted : LineStyle.Dashed,
        axisLabelVisible: true,
        title: `${a.dir === 'above' ? '▲' : '▼'}${fired ? ' ✓' : ''}`,
      });
    });
    return () => {
      for (const l of lines) {
        try {
          candle.removePriceLine(l);
        } catch {
          // el gráfico ya se ha destruido
        }
      }
    };
  }, [props.alerts, props.chartType]);

  /* ---------- redibujar cuando cambian dibujos, selección o herramienta ---------- */

  useEffect(() => {
    redrawRef.current();
  }, [props.drawings, props.selectedId, editing]);

  useEffect(() => {
    if (editing !== null && (editing !== props.selectedId || props.tool !== 'cursor')) setEditing(null);
  }, [props.selectedId, props.tool]);

  useEffect(() => {
    pendingRef.current = null;
    hoverRef.current = null;
    gestureRef.current = null;
    const aiming = props.tool !== 'cursor' && coarse;
    // en móvil las herramientas van debajo del gráfico
    if (aiming) hostRef.current?.scrollIntoView({ block: 'nearest' });
    aimRef.current = aiming ? centre() : null;
    redrawRef.current();
  }, [props.tool]);

  /* ---------- interacción de dibujo ---------- */

  const pointOf = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const place = (a: Anchor) => {
    const tool = propsRef.current.tool;
    if (tool === 'cursor') return;
    if (POINTS_NEEDED[tool] === 1) {
      const d = newDrawing(tool, [a]);
      if (tool === 'text') {
        const txt = window.prompt(tr('Texto:', 'Text:'));
        if (!txt?.trim()) return;
        d.text = txt;
      }
      propsRef.current.onCreate(d);
    } else if (!pendingRef.current) {
      pendingRef.current = a;
      hoverRef.current = a;
    } else {
      propsRef.current.onCreate(newDrawing(tool, [pendingRef.current, a]));
      pendingRef.current = null;
      hoverRef.current = null;
    }
    redrawRef.current();
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0 || propsRef.current.tool === 'cursor') return;
    if (e.pointerType === 'touch') {
      if (gestureRef.current) return;
      const aim = aimRef.current ?? centre();
      aimRef.current = aim;
      gestureRef.current = { id: e.pointerId, from: pointOf(e), aim, moved: false };
      e.currentTarget.setPointerCapture(e.pointerId);
      redrawRef.current();
      return;
    }
    aimRef.current = null;
    const a = fromPx(pointOf(e));
    if (a) place(a);
  };

  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    let pt = pointOf(e);
    if (e.pointerType === 'touch') {
      const g = gestureRef.current;
      if (!g || e.pointerId !== g.id) return;
      const dx = pt.x - g.from.x;
      const dy = pt.y - g.from.y;
      if (!g.moved && Math.hypot(dx, dy) < TOUCH_DRAG_THRESHOLD_PX) return;
      g.moved = true;
      const { w, h } = plotSize();
      pt = { x: Math.min(w, Math.max(0, g.aim.x + dx)), y: Math.min(h, Math.max(0, g.aim.y + dy)) };
      aimRef.current = pt;
    }
    if (pendingRef.current) hoverRef.current = fromPx(pt);
    redrawRef.current();
  };

  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = gestureRef.current;
    if (!g || e.pointerId !== g.id) return;
    gestureRef.current = null;
    const a = !g.moved && aimRef.current ? fromPx(aimRef.current) : null;
    if (a) place(a);
  };

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <div ref={hostRef} style={{ position: 'absolute', inset: 0 }} />
      <canvas
        ref={canvasRef}
        style={{
          position: 'absolute',
          inset: 0,
          zIndex: 10,
          width: '100%',
          height: '100%',
          pointerEvents: props.tool === 'cursor' ? 'none' : 'auto',
          cursor: 'crosshair',
          touchAction: 'none',
        }}
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={() => {
          gestureRef.current = null;
        }}
      />
      {coarse && props.tool !== 'cursor' && (
        <p className="aim-hint" role="status">
          {tr('Arrastra para mover la cruz y toca para fijar el punto', 'Drag to move the crosshair, tap to set the point')}
        </p>
      )}
      {coarse && props.tool === 'cursor' && !props.readOnly && editing !== null && editing === props.selectedId && (
        <p className="aim-hint" role="status">
          {tr('Arrastra para mover el punto y toca fuera para soltarlo', 'Drag to move the point, tap outside to release it')}
        </p>
      )}
    </div>
  );
}
