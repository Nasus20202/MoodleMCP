import { buildWebApp, bundleWorker } from '@mcp-commons/e2e';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Directory with the bundled Worker (`worker.js`). */
    bundleDir: string;
    /** Directory with the built setup page and consent screen, which the Worker's assets would serve. */
    webDir: string;
  }
}

export default function setup(project: TestProject): void {
  project.provide('bundleDir', bundleWorker());
  project.provide('webDir', buildWebApp());
}
