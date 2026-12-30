import { expect, test } from '@playwright/test';

const bars = Array.from({ length: 60 }, (_, i) => {
  const price = 2900 + i;
  return { Date: new Date(Date.UTC(2026, 6, 1 + i)).toISOString().slice(0, 10), AdjO: price, AdjH: price + 10, AdjL: price - 10, AdjC: price + 5, AdjVo: 1000 };
});

for (const [name, viewport] of [
  ['escritorio', { width: 1280, height: 800 }],
  ['móvil', { width: 360, height: 740 }],
] as const) {
  test(`en ${name}, el retraso de J-Quants se ve sobre la gráfica`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await page.addInitScript(() => {
      localStorage.setItem('kairos:jquants:key', 'clave-de-prueba');
      localStorage.setItem('kairos:settings', JSON.stringify({ symbol: 'JP:7203', interval: '1d' }));
    });
    await page.route('**/relay/jquants/**', (route) => route.fulfill({ json: { data: bars } }));
    await page.goto('/#/graficas');

    const note = page.getByRole('note').filter({ hasText: '12 semanas de retraso' });
    await expect(page.locator('.chart canvas').first()).toBeVisible();
    await note.scrollIntoViewIfNeeded();
    const onTop = await note.evaluate((el: HTMLElement) => {
      // con pointer-events: none, elementFromPoint lo ignoraría
      el.style.pointerEvents = 'auto';
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    expect(onTop).toBe(true);
  });
}
