/** Tramo en negro de la presentación: el scroll dibuja el mercado vela a vela (caída, compra y subida). */
import { tr } from './i18n';
import { useEffect, useRef } from 'react';

const TOTAL = 96;
const WINDOW = 40;
const LOW = 30; // vela del mínimo, donde se compra

const price = (i: number) =>
  (i <= LOW ? 100 - i * 1.6 : 52 + (i - LOW) * 0.9 + Math.max(i - 70, 0) * 1.4) + Math.sin(i * 1.7) * 3 + Math.sin(i * 0.53) * 4;

const CANDLES = Array.from({ length: TOTAL }, (_, i) => {
  const open = price(i - 1);
  const close = price(i);
  const wick = 1.5 + Math.abs(Math.sin(i * 2.9)) * 3;
  return { open, close, high: Math.max(open, close) + wick, low: Math.min(open, close) - wick };
});

const PHRASES = [
  [tr('Todos huyen.', 'Everyone runs.'), 0, 0.3],
  [tr('Tú lo ves.', 'You see it.'), 0.3, 0.55],
  [tr('Y no dudas.', 'And you don’t hesitate.'), 0.55, 0.82],
  [tr('Este es tu momento.', 'This is your moment.'), 0.82, 1.1],
] as const;

const clamp = (n: number) => Math.min(Math.max(n, 0), 1);

function bounds(count: number) {
  const seen = CANDLES.slice(Math.max(count - WINDOW, 0), count);
  return [Math.min(...seen.map((c) => c.low)), Math.max(...seen.map((c) => c.high))];
}

function draw(canvas: HTMLCanvasElement, progress: number) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = window.devicePixelRatio || 1;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  ctx.scale(dpr, dpr);

  const shown = 10 + progress * (TOTAL - 10);
  const whole = Math.floor(shown);
  const part = shown - whole;
  const [a, b] = [bounds(whole), bounds(Math.min(whole + 1, TOTAL))];
  const min = a[0] + (b[0] - a[0]) * part;
  const max = a[1] + (b[1] - a[1]) * part;
  const step = (w * 0.86) / WINDOW;
  const first = Math.max(shown - WINDOW, 0);
  const x = (i: number) => (i - first + 0.5) * step + w * 0.04;
  const y = (v: number) => h * 0.86 - ((v - min) / (max - min)) * h * 0.52;

  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  for (let line = 1; line < 8; line++) ctx.strokeRect(0, (h / 8) * line, w, 0);

  for (let i = Math.floor(first); i < Math.min(Math.ceil(shown), TOTAL); i++) {
    const c = CANDLES[i];
    const grow = clamp(shown - i); // la última vela se va formando
    const close = c.open + (c.close - c.open) * grow;
    ctx.fillStyle = ctx.shadowColor = close >= c.open ? '#1fd19a' : '#ff4d5e';
    ctx.shadowBlur = i >= shown - 3 ? 24 : 0;
    const top = y(Math.max(c.open, close));
    ctx.fillRect(x(i) - step * 0.32, top, step * 0.64, Math.max(y(Math.min(c.open, close)) - top, 2));
    ctx.fillRect(x(i) - 1, y(c.open + (c.high - c.open) * grow), 2, (y(c.low) - y(c.high)) * grow);
  }
  ctx.shadowBlur = 0;

  if (shown > LOW + 1) {
    const level = y(CANDLES[LOW].close);
    ctx.strokeStyle = ctx.fillStyle = '#1fd19a';
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(0, level);
    ctx.lineTo(w, level);
    ctx.stroke();
    ctx.font = '700 14px Helvetica, Arial, sans-serif';
    // fondo propio para que la etiqueta se lea cuando las velas pasan por detrás
    ctx.fillStyle = '#0b0b0b';
    ctx.fillRect(10, level - 28, ctx.measureText(tr('▲ COMPRA', '▲ BUY')).width + 12, 24);
    ctx.fillStyle = '#1fd19a';
    ctx.fillText(tr('▲ COMPRA', '▲ BUY'), 16, level - 10);
  }
}

export function Journey() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const section = ref.current;
    const root = section?.closest<HTMLElement>('.home');
    const canvas = section?.querySelector('canvas');
    if (!section || !root || !canvas) return;
    const update = () => {
      const h = root.clientHeight;
      const progress = clamp((root.scrollTop - h * 0.7) / (section.offsetHeight - h * 1.7));
      draw(canvas, progress);
      section.querySelectorAll('p').forEach((p, i) => {
        const [, from, to] = PHRASES[i];
        const show = clamp(Math.min((progress - from) / 0.05, (to - progress) / 0.05));
        p.style.opacity = String(show);
        p.style.translate = `0 ${(1 - show) * 30}px`;
      });
    };
    update();
    root.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      root.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);

  return (
    <div className="journey" aria-hidden="true" ref={ref}>
      <div className="journey-stage">
        <canvas />
        {PHRASES.map(([text]) => (
          <p key={text}>{text}</p>
        ))}
      </div>
    </div>
  );
}
