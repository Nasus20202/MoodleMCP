import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expectMatchesFile } from '@mcp-commons/e2e';

import type { Seed } from '../moodle/seed.ts';
import { DAY, utc } from './helpers.ts';

/** Where the expected responses live: `expected/<area>/<name>.json`, or `.md` for a tool that answers in text. */
const EXPECTED = join(dirname(fileURLToPath(import.meta.url)), 'expected');

/** Dates Moodle sets from the time of day (a course starts at midnight today), which differ from run to run. */
const STAMPED = new Set(['startdate', 'enddate']);

/**
 * A Unix time within a month of the seed's clock, as the offset from it: `@now+604800` (a week after). Rows Moodle
 * stamped while the seed ran, within a few minutes of its clock, are `@seeded`: the seed sets every time it means
 * to test (due dates, messages) at least eight minutes away from it.
 */
function relative(value: number, now: number): string | number {
  const delta = value - now;
  if (Math.abs(delta) < 300) return '@seeded';
  if (Math.abs(delta) > 30 * DAY) return value;
  return `@now${delta < 0 ? '-' : '+'}${Math.abs(delta)}`;
}

/** Everything in a response that changes from one fresh Moodle to the next, replaced by a stable stand-in. */
function normalise(value: unknown, now: number, key = ''): unknown {
  if (Array.isArray(value)) return value.map((item) => normalise(item, now, key));
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, normalise(v, now, k)]));
  }
  if (typeof value === 'number' && value > 1_000_000_000 && value < 4_000_000_000) {
    return STAMPED.has(key) ? '@stamped' : relative(value, now);
  }
  // An instant the server rendered as ISO 8601: normalise it by the same rule as a raw Unix time.
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(value)) {
    const seconds = Math.floor(Date.parse(value) / 1000);
    return STAMPED.has(key) ? '@stamped' : relative(seconds, now);
  }
  return typeof value === 'string' ? normaliseText(value, now) : value;
}

/** The same for text: the context id in file URLs, `time=` in calendar links, and dates printed as `2026-12-23 09:05 UTC`. */
export function normaliseText(text: string, now: number): string {
  let out = text
    .replace(/(image\.php\\?\/\w+\\?\/core\\?\/)\d+/g, '$1REV')
    .replace(/pluginfile\.php\/\d+\//g, 'pluginfile.php/CTX/')
    .replace(
      /([?&]time=)(\d{10})\b/g,
      (_, prefix: string, time: string) => `${prefix}${relative(Number(time), now)}`,
    );
  for (let days = -30; days <= 30; days++) {
    out = out.replaceAll(utc(now + days * DAY), `@now${days < 0 ? '-' : '+'}${Math.abs(days)}d`);
  }
  return out;
}

/**
 * Compares a tool's answer with the file in `expected/`. Ids are the ones the seed creates on a fresh Moodle; times
 * are offsets from the seed's clock.
 */
export function expectedResponse(seed: Seed) {
  return (name: string, actual: unknown): void =>
    expectMatchesFile(EXPECTED, name, actual, (value) =>
      typeof value === 'string' ? normaliseText(value, seed.now) : normalise(value, seed.now),
    );
}
