import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    name: 'e2e',
    include: ['src/**/*.test.ts'],
    // Need the coding-agent CLIs (`pnpm test:clients`) or Docker (`pnpm test:scenarios`).
    exclude: ['src/clients/**/*.client.test.ts', 'src/scenarios/**', '**/node_modules/**'],
    globalSetup: ['src/global-setup.ts'],
    // Each file boots a workerd instance.
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
