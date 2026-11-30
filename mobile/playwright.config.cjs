const { defineConfig } = require('@playwright/test');
if (process.env.FIXLY_E2E_DEMO !== '1') {
  throw new Error('Las pruebas crean solicitudes demo. Usa un proyecto Docker aislado y define FIXLY_E2E_DEMO=1.');
}
module.exports = defineConfig({
  testDir: './e2e',
  testMatch: '**/*.spec.cjs',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60000,
  expect: { timeout: 15000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: process.env.FIXLY_E2E_URL || 'http://localhost:9081',
    viewport: { width: 1360, height: 950 },
    locale: 'es-BO',
    timezoneId: 'America/La_Paz',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    headless: true,
  },
});
