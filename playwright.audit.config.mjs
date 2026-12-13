import os from 'node:os';
import path from 'node:path';

const WEB_PORT = Number(process.env.MPQ_AUDIT_WEB_PORT || 4174);
const BASE_URL = `http://127.0.0.1:${WEB_PORT}`;
const OUTPUT_DIR = path.join(os.homedir(), '.mpq-local-runtime', 'pw-audit-results');

export default {
  testDir: './tests',
  testMatch: ['audit-e2e.spec.mjs'],
  timeout: 45_000,
  expect: {
    timeout: 12_000
  },
  workers: 2,
  retries: 0,
  fullyParallel: false,
  forbidOnly: true,
  outputDir: OUTPUT_DIR,
  reporter: [['list']],
  use: {
    baseURL: BASE_URL,
    channel: 'msedge',
    headless: true,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 12_000,
    navigationTimeout: 20_000
  },
  webServer: {
    command: 'node scripts/audit-webserver.mjs',
    url: `${BASE_URL}/health`,
    timeout: 60_000,
    reuseExistingServer: false,
    stdout: 'pipe',
    stderr: 'pipe'
  },
  projects: [
    {
      name: 'desktop',
      use: {
        viewport: { width: 1440, height: 900 },
        hasTouch: false,
        isMobile: false
      }
    },
    {
      name: 'mobile',
      use: {
        viewport: { width: 375, height: 812 },
        hasTouch: true,
        isMobile: true
      }
    }
  ]
};
