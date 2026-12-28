import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { robots, siteRoot, siteTags, sitemap } from './src/seo.ts';

function seo(url: string | undefined): Plugin {
  const root = siteRoot(url);
  return {
    name: 'kairos-seo',
    apply: (_, env) => env.command === 'build' && !env.isSsrBuild,
    transformIndexHtml: (html) => (root ? html.replace('</head>', `  ${siteTags(root)}\n  </head>`) : html),
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots(root) });
      if (root) this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemap(root) });
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), seo(loadEnv(mode, process.cwd()).VITE_SITE_URL)],
  base: './',
  test: {
    environment: 'node',
    env: { VITE_API_URL: 'https://api.test' },
    include: ['src/**/*.test.ts', 'packages/*/src/**/*.test.ts', 'services/*/src/**/*.test.ts'],
  },
}));
