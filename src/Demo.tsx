/** Vídeo de la app en uso, con un titular y capítulos sincronizados con lo que se ve. */
import { tr } from './i18n';
import { useEffect, useRef, useState } from 'react';

// [segundo del vídeo en que empieza, capítulo, titular]
const CHAPTERS = [
  [0, tr('Velas', 'Candles'), tr('Del minuto al mes, en un clic.', 'From one minute to one month, in one click.')],
  [5, tr('Multigráfica', 'Multi-chart'), tr('Varias temporalidades a la vez.', 'Several timeframes at once.')],
  [12, tr('Mercados', 'Markets'), tr('Salta de un símbolo a otro.', 'Jump from one symbol to another.')],
  [15.9, tr('Indicadores', 'Indicators'), tr('Añade contexto sin salir de la gráfica.', 'Add context without leaving the chart.')],
  [23.5, 'Replay', tr('Ensaya barra a barra.', 'Practice bar by bar.')],
] as const;

export function Demo() {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  // se reproduce solo mientras se ve, para que no empiece a medias
  useEffect(() => {
    const v = video.current;
    if (!v || still) return;
    const seen = new IntersectionObserver(([e]) => (e.isIntersecting ? void v.play().catch(() => {}) : v.pause()), { threshold: 0.4 });
    seen.observe(v);
    return () => seen.disconnect();
  }, [still]);

  const follow = () => {
    const t = video.current?.currentTime ?? 0;
    setActive(CHAPTERS.reduce((found, [start], i) => (t >= start ? i : found), 0));
  };
  const jump = (start: number) => {
    const v = video.current;
    if (!v) return;
    v.currentTime = start;
    void v.play().catch(() => {});
  };

  return (
    <section className="home-demo">
      <p className="home-caption" key={active}>
        {CHAPTERS[active][2]}
      </p>
      <div className="home-shot-wrap">
        <video
          ref={video}
          className="home-shot"
          poster="demo.jpg"
          width={1280}
          height={800}
          aria-label={tr('Demostración de las gráficas de Kairos', 'Demo of Kairos charts')}
          preload="metadata"
          controls={still}
          muted
          loop
          playsInline
          onTimeUpdate={follow}
        >
          <source src="demo.webm" type="video/webm" />
          <source src="demo.mp4" type="video/mp4" />
        </video>
      </div>
      <div className="home-chapters">
        {CHAPTERS.map(([start, name], i) => (
          <button key={name} aria-pressed={i === active} onClick={() => jump(start)}>
            {name}
          </button>
        ))}
      </div>
    </section>
  );
}
