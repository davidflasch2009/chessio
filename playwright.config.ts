import { defineConfig, devices } from '@playwright/test'

const PORT = 4173

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/chessio/`,
    trace: 'retain-on-failure',
    // Der Service Worker wird nur im Offline-Test gebraucht und dort eingeschaltet.
    serviceWorkers: 'block',
  },
  projects: [{ name: 'iPhone 14', use: { ...devices['iPhone 14'] } }],
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/chessio/`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
