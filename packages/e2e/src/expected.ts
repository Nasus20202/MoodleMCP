import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { expect } from 'vitest';

/** Rewrites the expected files instead of comparing with them: `UPDATE_EXPECTED=1 pnpm test`, then read the diff. */
const UPDATE = Boolean(process.env.UPDATE_EXPECTED);

/**
 * Compares a tool's answer with `<root>/<name>.json` (`.md` for an answer in text). The files hold what a model is
 * told, kept out of the tests so that a change to a tool shows as a change to one file. `normalise` replaces what
 * differs from run to run.
 */
export function expectMatchesFile(
  root: string,
  name: string,
  actual: unknown,
  normalise: (value: unknown) => unknown = (value) => value,
): void {
  const isText = typeof actual === 'string';
  const file = join(root, `${name}.${isText ? 'md' : 'json'}`);
  const normalised = normalise(actual);
  const written = isText ? `${normalised as string}\n` : `${JSON.stringify(normalised, null, 2)}\n`;
  if (UPDATE) {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, written);
    return;
  }
  if (!existsSync(file)) {
    throw new Error(`No expected response ${file}; run with UPDATE_EXPECTED=1 to write it, and read it.`);
  }
  const expected = readFileSync(file, 'utf8');
  if (isText) expect(written).toBe(expected);
  else expect(normalised).toEqual(JSON.parse(expected));
}
