import { type RunningWorker, startWorker } from '@mcp-commons/e2e';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';

import { queryDatabase, SCENARIO_SITE } from '../moodle/docker.ts';
import { ContainerNetwork } from '../moodle/forward.ts';
import { sendToContainer } from '../moodle/http.ts';
import type { Seed } from '../moodle/seed.ts';

export interface Scenario {
  worker: RunningWorker;
  network: ContainerNetwork;
  seed: Seed;
  /** Signs in the way the Moodle app does and returns the user's web service token. */
  tokenFor(username: 'alice' | 'bob' | 'tina'): Promise<string>;
  /** Runs SQL against Moodle's database; rows come back as `|`-separated lines. */
  sql(query: string): Promise<string>;
}

/** Starts the real Worker in front of the shared Moodle container for the enclosing `describe`. */
export function useScenario(env: Record<string, string> = {}): Scenario {
  const { port, project, seed } = inject('moodle');
  const network = new ContainerNetwork(SCENARIO_SITE, port);
  const scenario = {
    network,
    seed,
    sql: (query) => queryDatabase(project, query),
    async tokenFor(username) {
      const res = await sendToContainer(port, new URL(SCENARIO_SITE).host, '/login/token.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new TextEncoder().encode(
          new URLSearchParams({ username, password: seed.password, service: 'moodle_mobile_app' }).toString(),
        ),
      });
      const body = JSON.parse(res.body.toString()) as { token?: string; error?: string };
      if (!body.token) throw new Error(`Moodle gave ${username} no token: ${body.error ?? res.status}`);
      return body.token;
    },
  } as Scenario;

  beforeAll(async () => {
    scenario.worker = await startWorker({
      bundleDir: inject('bundleDir'),
      name: 'moodle-mcp',
      network,
      defaults: { MOODLE_URL: SCENARIO_SITE, ALLOWED_MOODLE_HOSTS: '' },
      env,
    });
  });
  afterAll(async () => {
    await scenario.worker.stop();
  });
  beforeEach(() => {
    network.reset();
  });
  return scenario;
}
