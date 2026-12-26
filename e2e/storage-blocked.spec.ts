import { expect, test } from './fixtures';

test('la web arranca con el almacenamiento bloqueado', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('bloqueado', 'SecurityError');
      },
    });
  });
  await page.goto('/#/graficas');
  await expect(page.getByRole('button', { name: '4h', exact: true }).first()).toBeVisible();
  expect(errors).toEqual([]);
});
