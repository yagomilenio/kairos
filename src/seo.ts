/** Ficheros y etiquetas SEO que necesitan la URL pública. Sin VITE_SITE_URL no se genera ninguno. */
export function siteRoot(url: string | undefined): string | null {
  if (!url) return null;
  const { protocol, origin, pathname } = new URL(url);
  if (protocol !== 'https:') throw new Error('VITE_SITE_URL tiene que ser HTTPS');
  return `${origin}${pathname.replace(/\/*$/, '/')}`;
}

const escapeXml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

export const robots = (root: string | null): string => `User-agent: *\nAllow: /\n${root ? `Sitemap: ${root}sitemap.xml\n` : ''}`;

export const sitemap = (root: string): string =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <url><loc>${escapeXml(root)}</loc></url>\n</urlset>\n`;

export const siteTags = (root: string): string =>
  [
    `<link rel="canonical" href="${escapeXml(root)}" />`,
    `<meta property="og:url" content="${escapeXml(root)}" />`,
    `<meta property="og:image" content="${escapeXml(root)}demo.jpg" />`,
  ].join('\n    ');
