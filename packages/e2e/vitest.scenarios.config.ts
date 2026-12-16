import { defineConfig } from 'vitest/config';

// Scenarios against a real Moodle in Docker; Docker must be running, so this is not part of `pnpm test`.
export default defineConfig({
  test: {
    name: 'e2e-scenarios',
    include: ['src/scenarios/**/*.scenario.test.ts'],
    globalSetup: ['src/scenarios/global-setup.ts'],
    // One Moodle serves every file, and the read-only check counts rows and log lines: files must not overlap.
    fileParallelism: false,
    // Real Moodle answers slower than the mock.
    testTimeout: 60_000,
    // Booting two containers and installing Moodle takes a few minutes.
    hookTimeout: 600_000,
  },
});
