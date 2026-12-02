import { defineConfig } from '@playwright/test';
import { fileURLToPath } from 'node:url';

const cwd = fileURLToPath(new URL('../', import.meta.url));
export default defineConfig({
  testDir: fileURLToPath(new URL('./', import.meta.url)),
  testMatch: 'demo.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 30_000,
  expect: { timeout: 15_000 },
  reporter: 'list',
  outputDir: '../../playwright-report/artifacts',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    headless: true,
    viewport: { width: 1440, height: 1000 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'bun run build && bun run preview',
    cwd,
    url: 'http://127.0.0.1:4173/traces/source.json',
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
    env: { VITE_PUBLIC_MODE: '1', NODE_ENV: 'production' },
  },
});
