import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyPageMeta, PAGE_META } from './pageMeta';

function fakeDocument() {
  const content = new Map<string, string>();
  const doc = {
    title: '',
    querySelector: (selector: string) => ({ setAttribute: (_: string, value: string) => content.set(selector, value) }),
  };
  return { doc: doc as unknown as Document, content, raw: doc };
}

describe('metadatos de la página', () => {
  it('en inglés cambia título, descripción y Open Graph', () => {
    const { doc, content, raw } = fakeDocument();
    applyPageMeta('en', doc);
    expect(raw.title).toBe('Kairos: crypto and stock candlestick charts');
    expect(content.get('meta[name="description"]')).toBe(PAGE_META.en.description);
    expect(content.get('meta[property="og:title"]')).toBe(PAGE_META.en.title);
    expect(content.get('meta[property="og:description"]')).toBe(PAGE_META.en.description);
    expect(content.get('meta[property="og:locale"]')).toBe('en_GB');
  });

  it('el español coincide con index.html', () => {
    const html = readFileSync('index.html', 'utf8');
    const { title, description, locale } = PAGE_META.es;
    expect(html).toContain(`<title>${title}</title>`);
    expect(html).toContain(`name="description" content="${description}"`);
    expect(html).toContain(`property="og:title" content="${title}"`);
    expect(html).toContain(`property="og:description" content="${description}"`);
    expect(html).toContain(`property="og:locale" content="${locale}"`);
  });
});
