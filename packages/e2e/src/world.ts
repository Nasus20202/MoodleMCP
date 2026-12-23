import { type RunningWorker, startWorker } from '@mcp-commons/e2e';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';

import { AI_WORKER_SCRIPT, MockAi } from './mock/ai.ts';
import { SITE_URL } from './mock/data.ts';
import { type MockMoodle, type MockNetwork, mockSites } from './mock/moodle.ts';

const COMPATIBILITY_DATE = '2026-10-12';

export interface World {
  worker: RunningWorker;
  network: MockNetwork;
  /** The Worker's default site. */
  moodle: MockMoodle;
  /** A second institution, which callers may select with the site header when the Worker allows it. */
  other: MockMoodle;
  /** Workers AI's document conversion; only bound when the suite asks for it with `ai`. */
  ai: MockAi;
}

/**
 * Starts the real Worker with a mock Moodle behind it for the tests of the enclosing `describe`, and
 * resets the mock between tests (and, with `clearLogs`, the Worker's captured log lines). The returned object is filled in once the Worker is up.
 */
export function useWorld(
  env: Record<string, string> = {},
  options: { clearLogs?: boolean; ai?: boolean } = {},
): World {
  const ai = new MockAi();
  const world = { ...mockSites(), ai } as World;

  beforeAll(async () => {
    world.worker = await startWorker({
      bundleDir: inject('bundleDir'),
      name: 'moodle-mcp',
      network: world.network,
      defaults: { MOODLE_URL: SITE_URL, ALLOWED_MOODLE_HOSTS: '' },
      env,
      ...(options.ai && {
        serviceBindings: { AI: { name: 'workers-ai', entrypoint: 'Ai' } },
        extraWorkers: [
          {
            name: 'workers-ai',
            modules: true,
            script: AI_WORKER_SCRIPT,
            compatibilityDate: COMPATIBILITY_DATE,
            serviceBindings: { CONVERTER: (request: Request) => ai.handle(request) },
          },
        ],
      }),
    });
  });
  afterAll(async () => {
    await world.worker.stop();
  });
  beforeEach(async () => {
    world.network.reset();
    ai.reset();
    if (options.clearLogs) await world.worker.clearLogs();
  });
  return world;
}
