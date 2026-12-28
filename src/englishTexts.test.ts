import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AlertsPanel } from './Alerts';
import { COLUMNS } from './columns';
import type { AlertsApi } from './useAlerts';

vi.mock('./i18n', () => ({ lang: 'en', tr: (_es: string, en: string) => en }));

describe('textos en inglés', () => {
  it('las columnas de rendimiento dicen «1 day ago» en singular', () => {
    const titles = COLUMNS.map((c) => c.title ?? '').join('\n');
    expect(titles).toContain(' 1 day ago');
    expect(titles).not.toContain(' 1 days ago');
  });

  it('el ejemplo del precio de alerta usa el formato de la escala', () => {
    const api = { price: 64123.456789, alerts: [], notices: [] } as unknown as AlertsApi;
    expect(renderToStaticMarkup(createElement(AlertsPanel, { api }))).toContain('placeholder="Now 64,123.46"');
  });
});
