import { describe, expect, it } from 'vitest';
import { robots, siteRoot, siteTags, sitemap } from './seo';

describe('SEO', () => {
  it('sin URL pública no anuncia sitemap', () => {
    expect(siteRoot(undefined)).toBeNull();
    expect(siteRoot('')).toBeNull();
    expect(robots(null)).toBe('User-agent: *\nAllow: /\n');
  });

  it('normaliza la URL y la usa en sitemap, robots y etiquetas', () => {
    const root = siteRoot('https://example.org/kairos?a=1#b')!;
    expect(root).toBe('https://example.org/kairos/');
    expect(sitemap(root)).toContain('<loc>https://example.org/kairos/</loc>');
    expect(robots(root)).toContain('Sitemap: https://example.org/kairos/sitemap.xml');
    expect(siteTags(root)).toContain('content="https://example.org/kairos/demo.jpg"');
  });

  it('rechaza una URL sin HTTPS', () => {
    expect(() => siteRoot('http://example.org')).toThrow('HTTPS');
  });
});
