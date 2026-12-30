import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.E2E_PORT ?? 4173);

export default defineConfig({
  testDir: './e2e',
  // Las capturas de referencia se generan en cada ejecución: van con los resultados, no con el código.
  snapshotPathTemplate: 'test-results/capturas/{testFileName}/{arg}{ext}',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1280, height: 800 },
    // Las pruebas leen los textos en español.
    locale: 'es-ES',
    // Las pruebas parten de alguien que ya pasó la bienvenida.
    storageState: { cookies: [], origins: [{ origin: `http://localhost:${PORT}`, localStorage: [{ name: 'kairos.welcomed', value: '1' }] }] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // Se prueba el build de producción, no el servidor de desarrollo.
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    // Client ID ficticio: sin él no se muestra la sincronización con Google. Los tests no llaman a Google.
    env: { VITE_GOOGLE_CLIENT_ID: 'e2e-client-id', VITE_API_URL: 'https://api.test' },
  },
});
