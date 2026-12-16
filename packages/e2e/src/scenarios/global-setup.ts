import type { TestProject } from 'vitest/node';

import { bundleWorker } from '../build.ts';
import { removeLeftovers, startMoodle } from '../moodle/docker.ts';
import type { Seed } from '../moodle/seed.ts';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Directory with the bundled Worker (`worker.js`). */
    bundleDir: string;
    /** The Moodle container every scenario file shares: it is only ever read. */
    moodle: { port: number; database: string; seed: Seed };
  }
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  await removeLeftovers();
  project.provide('bundleDir', bundleWorker());
  const moodle = await startMoodle();
  project.provide('moodle', { port: moodle.port, database: moodle.database, seed: moodle.seed });
  return () => moodle.stop();
}
