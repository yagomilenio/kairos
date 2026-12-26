import { expect, test } from './fixtures';

for (const [link, heading] of [
  ['Privacidad', 'Política de privacidad'],
  ['Condiciones', 'Condiciones de uso'],
]) {
  test(`el pie enlaza a ${heading}`, async ({ page }) => {
    await page.goto('/');
    await page.getByRole('link', { name: link, exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  });
}
