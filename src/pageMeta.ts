import type { Lang } from './i18n';

/** Textos de la pestaña y de las etiquetas. El español repite el de index.html, que es lo que ven los robots sin JavaScript. */
export const PAGE_META = {
  es: {
    title: 'Kairos: gráficos de velas de cripto y acciones',
    description:
      'Gráficos de velas de cripto y acciones en el navegador, con indicadores, dibujos, replay y alertas de precio. Sin cuenta y con el código abierto.',
    locale: 'es_ES',
  },
  en: {
    title: 'Kairos: crypto and stock candlestick charts',
    description:
      'Crypto and stock candlestick charts in the browser, with indicators, drawings, replay and price alerts. No account needed, and the code is open source.',
    locale: 'en_GB',
  },
} satisfies Record<Lang, { title: string; description: string; locale: string }>;

export function applyPageMeta(lang: Lang, doc: Document = document): void {
  const { title, description, locale } = PAGE_META[lang];
  doc.title = title;
  const set = (selector: string, content: string) => doc.querySelector(selector)?.setAttribute('content', content);
  set('meta[name="description"]', description);
  set('meta[property="og:title"]', title);
  set('meta[property="og:description"]', description);
  set('meta[property="og:locale"]', locale);
}
