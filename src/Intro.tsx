/** Animación de entrada: una gráfica cae, se compra, sube y tres de sus velas forman la K. */
import { tr } from './i18n';
import { useEffect, type RefObject } from 'react';

// velas de la gráfica que se desvanecen: [x, arriba, abajo, sube, segundos en que aparece]
const CHART = [
  [-18, 2, 8, false, 0],
  [-12, 7, 14, false, 0.18],
  [-6, 12, 17, false, 0.36],
  [0, 16, 25, false, 0.54],
  [20, 19, 24, true, 1.7],
  [26, 14, 21, true, 1.88],
  [32, 11, 16, true, 2.06],
  [38, 7, 13, true, 2.24],
  [44, 5, 9, true, 2.42],
] as const;

// las tres que forman la K (misma forma que Logo.tsx): [nombre, mecha, cuerpo, segundos en que aparece]
const HEROES = [
  ['down', 'M0 0V-12.73', 'M0 0V-11.03', 0.72],
  ['up', 'M0 0V-12.73', 'M0 0V-11.03', 1.52],
  ['stem', 'M0 -11V11', 'M0 -9.5V9.5', 2.6],
] as const;

const at = (s: number) => ({ animationDelay: `${s}s` });

const clamp = (n: number) => Math.min(Math.max(n, 0), 1);

/** Publica el avance del scroll como variables CSS (--p, la entrada) y marca lo que va entrando. */
export function useScrollEffects(ref: RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const update = () => {
      const h = root.clientHeight;
      root.style.setProperty('--p', String(clamp(root.scrollTop / (h * 0.7))));
      for (const el of root.querySelectorAll('.home-features li')) {
        if (el.getBoundingClientRect().top < h * 0.92) el.classList.add('seen');
      }
    };
    update();
    root.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      root.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [ref]);
}

export function Intro() {
  return (
    <div className="intro" aria-hidden="true">
      <div className="intro-stage">
        <div className="brand intro-logo">
          <svg viewBox="7.5 6.5 19.5 19">
            <g className="intro-chart">
              {CHART.map(([x, top, bottom, up, delay]) => (
                <g key={x} className={up ? 'pop rise' : 'pop fall'} style={at(delay)}>
                  <path d={`M${x} ${top - 2}V${bottom + 2}`} strokeWidth="1.2" />
                  <path d={`M${x} ${top}V${bottom}`} strokeWidth="4" />
                </g>
              ))}
              <g className="order">
                <path d="M-20 30.5H52" strokeWidth="0.3" strokeDasharray="1.5 1" />
                <text x="9" y="35.5">
                  {tr('▲ COMPRA', '▲ BUY')}
                </text>
              </g>
            </g>
            {HEROES.map(([name, wick, body, delay]) => (
              <g key={name} className={`hero hero-${name}`}>
                <g className="pop" style={at(delay)}>
                  <path d={wick} strokeWidth="1.5" />
                  <path d={body} strokeWidth="5" />
                </g>
              </g>
            ))}
          </svg>
          <span>airos</span>
        </div>
        <p className="intro-tag">{tr('Gráficas de cripto y acciones, con dibujo, indicadores y alertas.', 'Crypto and stock charts, with drawing tools, indicators and alerts.')}</p>
        <div className="intro-hint">{tr('Desliza ↓', 'Scroll ↓')}</div>
      </div>
    </div>
  );
}
