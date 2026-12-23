import { bundleWorker } from '@mcp-commons/e2e';
import type { TestProject } from 'vitest/node';

import { removeLeftovers, startMoodle } from '../moodle/docker.ts';
import type { Seed } from '../moodle/seed.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Directory with the bundled Worker (`worker.js`). */
    bundleDir: string;
    /** The Moodle container every scenario file shares: it is only ever read. */
    moodle: { port: number; project: string; seed: Seed };
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  await removeLeftovers();
  project.provide('bundleDir', bundleWorker());
  const moodle = await startMoodle();
  project.provide('moodle', { port: moodle.port, project: moodle.project, seed: moodle.seed });
  return () => moodle.stop();
}
