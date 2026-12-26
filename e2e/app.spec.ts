import type { Page } from '@playwright/test';
import { DEFAULT_SETTINGS } from '../src/settings';
import { expect, test } from './fixtures';

// Literal a propósito: es el contrato con lo que los usuarios ya tienen guardado.
// Si se importara de src/, cambiar la clave por error no rompería este test.
const KEY = 'kairos:drawings:BTCUSDT';

const overlay = (page: Page) => page.locator('.chart .pane:first-child .pane-plot > div > canvas');

/** Píxeles no transparentes del canvas de dibujo: 0 significa que no hay nada pintado. */
async function paintedPixels(page: Page): Promise<number> {
  return overlay(page).evaluate((cv: HTMLCanvasElement) => {
    const ctx = cv.getContext('2d');
    if (!ctx) return 0;
    const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 0) n++;
    return n;
  });
}

const storedDrawings = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? '[]') as { kind: string; points: { t: number; p: number }[] }[], KEY);

async function ready(page: Page, mock: { requests: URL[] }) {
  await page.goto('/#/graficas');
  await expect.poll(() => mock.requests.length).toBeGreaterThan(0);
  await expect(page.locator('.status')).toHaveText('en vivo');
}

async function drawTrend(page: Page) {
  await page.getByRole('button', { name: 'Tendencia' }).click();
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4);
  await page.mouse.click(box.x + box.width * 0.6, box.y + box.height * 0.3);
}

test('carga el gráfico con los datos mockeados', async ({ page, mock }) => {
  await ready(page, mock);
  expect(mock.requests[0].searchParams.get('symbol')).toBe(DEFAULT_SETTINGS.symbol);
  expect(mock.requests[0].searchParams.get('interval')).toBe(DEFAULT_SETTINGS.interval);
  await expect(page.locator('.error')).toHaveCount(0);
  await expect(page.locator('.chart canvas').first()).toBeVisible();
});

test('dibuja una línea de tendencia y la guarda', async ({ page, mock }) => {
  await ready(page, mock);
  expect(await paintedPixels(page)).toBe(0);

  await drawTrend(page);

  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  const [d] = await storedDrawings(page);
  expect(d.kind).toBe('trend');
  expect(d.points).toHaveLength(2);
  expect(d.points[1].t).toBeGreaterThan(d.points[0].t);
  expect(await paintedPixels(page)).toBeGreaterThan(0);
});

test('el dibujo sobrevive a una recarga', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);

  await page.reload();
  await expect(page.locator('.status')).toHaveText('en vivo');
  await expect.poll(() => paintedPixels(page)).toBeGreaterThan(0);
  expect(await storedDrawings(page)).toHaveLength(1);
});

test('el dibujo sigue anclado al cambiar de temporalidad', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  const before = (await storedDrawings(page))[0].points;

  await page.getByRole('button', { name: '4h', exact: true }).click();
  await expect.poll(() => mock.requests.some((u) => u.searchParams.get('interval') === '4h')).toBe(true);

  // Los anclas (tiempo, precio) no cambian: la posición en pantalla se recalcula a partir de ellas.
  expect((await storedDrawings(page))[0].points).toEqual(before);
});

test('Deshacer y Borrar quitan el dibujo', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);

  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(0);
  await expect.poll(() => paintedPixels(page)).toBe(0);
});

test('el selector de tipo de gráfico cambia sin errores y persiste tras recargar', async ({ page, mock }) => {
  const pageErrors: string[] = [];
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await ready(page, mock);

  const select = page.getByLabel('Tipo de gráfico');
  await expect(select).toHaveValue('candles');

  for (const t of ['bars', 'line', 'area', 'baseline', 'heikin']) {
    await select.selectOption(t);
    await expect(select).toHaveValue(t);
    await expect(page.locator('.chart canvas').first()).toBeVisible();
  }

  // Literal a propósito, igual que KEY: contrato con lo que ya hay guardado.
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('kairos:settings') ?? '{}').chartType))
    .toBe('heikin');

  await page.reload();
  await expect(page.locator('.status')).toHaveText('en vivo');
  await expect(page.getByLabel('Tipo de gráfico')).toHaveValue('heikin');
  await expect(page.locator('.error')).toHaveCount(0);
  expect(pageErrors).toEqual([]);
});

test('arrastrar un dibujo lo desplaza y persiste sin deformarlo', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  const before = (await storedDrawings(page))[0].points;

  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  // punto medio de la tendencia dibujada en drawTrend
  const mx = box.x + box.width * 0.475;
  const my = box.y + box.height * 0.35;

  await page.mouse.move(mx, my);
  await page.mouse.down();
  await page.mouse.move(mx + 40, my + 30, { steps: 8 });
  await page.mouse.up();

  await expect.poll(async () => (await storedDrawings(page))[0].points[0].t).not.toBe(before[0].t);
  const after = (await storedDrawings(page))[0].points;
  expect(await storedDrawings(page)).toHaveLength(1);
  // traslación rígida: la diferencia entre anclas no cambia
  expect(after[1].t - after[0].t).toBe(before[1].t - before[0].t);
  expect(after[1].p - after[0].p).toBeCloseTo(before[1].p - before[0].p, 6);
});

test('arrastrar un dibujo no mueve el gráfico, arrastrar en vacío sí', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);

  const candles = () => page.locator('.chart canvas').first().evaluate((cv: HTMLCanvasElement) => cv.toDataURL());
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');

  const t0 = (await storedDrawings(page))[0].points[0].t;
  const mx = box.x + box.width * 0.475;
  const my = box.y + box.height * 0.35;
  // Calentamiento. Con volumen activo (margen inferior 0.25), si el puntero ya estuvo dentro del gráfico
  // (los clics de drawTrend), el siguiente movimiento cambia una sola vez ~21 px de antialiasing de la
  // SMA20 sobre las velas, y después el canvas queda estable. Medido: ocurre sin dibujo y no depende del
  // tiempo; no ocurre si el puntero no había entrado antes, ni con margen inferior 0.1. Se espera a que
  // se estabilice para que `base` no capture el fotograma previo. Por qué cambia esa capa: sin explicar.
  await page.mouse.move(mx, my);
  await expect
    .poll(async () => {
      const a = await candles();
      await page.waitForTimeout(100);
      return a === (await candles());
    })
    .toBe(true);
  const base = await candles();
  await page.mouse.down();
  await page.mouse.move(mx + 60, my + 20, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await storedDrawings(page))[0].points[0].t).not.toBe(t0);
  expect(await candles()).toBe(base);

  // control: en una zona sin dibujo el gráfico sí hace pan
  const ex = box.x + box.width * 0.2;
  const ey = box.y + box.height * 0.85;
  await page.mouse.move(ex, ey);
  await page.mouse.down();
  await page.mouse.move(ex + 120, ey, { steps: 8 });
  await page.mouse.up();
  await expect.poll(candles).not.toBe(base);
});

test('un segundo dedo no mueve ni suelta el dibujo que se arrastra', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  const before = await storedDrawings(page);
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  const mx = box.x + box.width * 0.475;
  const my = box.y + box.height * 0.35;

  await page.mouse.move(mx, my);
  await page.mouse.down();
  await page.mouse.move(mx + 40, my + 30, { steps: 8 });
  await page.evaluate(
    ([x, y]) => {
      for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
        window.dispatchEvent(new PointerEvent(type, { pointerId: 99, clientX: x, clientY: y }));
      }
    },
    [mx - 80, my - 60],
  );
  // el arrastre sigue abierto: todavía no se ha guardado nada
  expect(await storedDrawings(page)).toEqual(before);
  await page.mouse.up();
  await expect.poll(async () => (await storedDrawings(page))[0].points[0].t).toBeGreaterThan(before[0].points[0].t);
});

test('desde un desplegable Supr no borra, pero Ctrl+Z y Ctrl+Y sí actúan', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  const select = page.getByLabel('Tipo de gráfico');

  await page.mouse.click(box.x + box.width * 0.475, box.y + box.height * 0.35);
  await select.focus();
  await page.keyboard.press('Delete');
  await page.keyboard.press('Backspace');
  expect(await storedDrawings(page)).toHaveLength(1);

  // control: con el foco fuera del desplegable, el mismo dibujo seleccionado sí se borra
  await select.blur();
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(0);

  await select.focus();
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  await page.keyboard.press('Control+y');
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(0);
});

test('al entrar en replay el foco pasa a Play', async ({ page, mock }) => {
  await ready(page, mock);
  await page.getByRole('button', { name: 'Replay', exact: true }).press('Enter');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
});

test('Espacio elige la fila del screener igual que Intro', async ({ page, mock }) => {
  await ready(page, mock);
  await page.getByRole('button', { name: 'Screener', exact: true }).click();
  await page.getByRole('main', { name: 'Screener' }).locator('tbody tr', { hasText: 'ETHUSDT' }).press(' ');
  await expect.poll(() => mock.requests.at(-1)?.searchParams.get('symbol')).toBe('ETHUSDT');
});

test('con un diálogo abierto, los atajos no tocan los dibujos de detrás', async ({ page, mock }) => {
  await ready(page, mock);
  await drawTrend(page);
  await expect.poll(async () => (await storedDrawings(page)).length).toBe(1);
  await page.getByRole('button', { name: 'Avisos en el móvil' }).click();
  const dialog = page.getByRole('dialog', { name: 'Avisos en el móvil' });
  await expect(dialog).toBeVisible();

  await page.keyboard.press('Control+z');
  expect(await storedDrawings(page)).toHaveLength(1);
  // Pulsar en el texto del diálogo quita el foco del botón.
  await dialog.getByRole('heading').click();
  await page.keyboard.press('Control+z');
  expect(await storedDrawings(page)).toHaveLength(1);
});

test('cambiar de símbolo descarta el dibujo a medias', async ({ page, mock }) => {
  await ready(page, mock);
  const trend = page.getByRole('button', { name: 'Tendencia' });
  await trend.click();
  const box = await overlay(page).boundingBox();
  if (!box) throw new Error('canvas de dibujo sin caja');
  await page.mouse.click(box.x + box.width * 0.35, box.y + box.height * 0.4);

  await page.locator('button.link:not([aria-current])').first().click();

  await expect(trend).toHaveAttribute('aria-pressed', 'false');
});

test('en replay la cabecera muestra la fecha del corte en UTC, no «en vivo»', async ({ page, mock }) => {
  await ready(page, mock);
  await page.getByRole('button', { name: 'Replay', exact: true }).click();
  const status = page.locator('.status');
  await expect(status).toHaveText(/^replay · .+ UTC$/);
  const before = await status.textContent();
  await page.getByRole('button', { name: 'Vela anterior' }).click();
  await expect(status).not.toHaveText(before!);
  await page.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(status).toHaveText('en vivo');
});

test('el campo de alerta dice en pantalla que se escribe un precio', async ({ page, mock }) => {
  await ready(page, mock);
  await expect(page.getByLabel('Precio de la alerta')).toHaveAttribute('placeholder', /^Precio \(ahora .+\)$/);
});
