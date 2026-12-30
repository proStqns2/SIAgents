import { defineConfig } from '@playwright/test';

const local = !process.env.CI;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    launchOptions: executablePath ? {
      executablePath,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--disable-setuid-sandbox',
        '--no-zygote',
        '--ignore-gpu-blocklist',
        '--in-process-gpu',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    } : undefined,
  },
  webServer: [
    {
      command: 'pnpm --filter @nexus-cad/api dev',
      url: 'http://127.0.0.1:3001/api/health',
      reuseExistingServer: local,
      timeout: 120_000,
    },
    {
      // En CI, le build est déjà disponible : le preview évite qu’une optimisation
      // Vite dev recharge la page pendant le premier worker JSCAD et perde l’état HITL.
      command: process.env.CI
        ? 'pnpm --filter @nexus-cad/web exec vite preview --host 0.0.0.0 --port 5173'
        : 'pnpm --filter @nexus-cad/web dev',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: local,
      timeout: 120_000,
    },
  ],
  projects: [
    { name: 'desktop-1920', use: { viewport: { width: 1920, height: 1080 } } },
    { name: 'laptop-1440', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'laptop-1280', use: { viewport: { width: 1280, height: 800 } } },
    { name: 'tablet-768', use: { viewport: { width: 768, height: 1024 } } },
    { name: 'mobile-390', use: { viewport: { width: 390, height: 844 } } },
  ],
});
