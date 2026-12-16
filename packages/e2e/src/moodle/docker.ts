import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { sendToContainer } from './http.ts';
import type { Seed } from './seed.ts';

const run = promisify(execFile);

// renovate: datasource=docker depName=erseco/alpine-moodle
const MOODLE_IMAGE = 'erseco/alpine-moodle:v5.3.2';
// renovate: datasource=docker depName=postgres
const POSTGRES_IMAGE = 'postgres:17-alpine';

/** The address Moodle believes it has. The Worker is configured with it; the forwarder maps it to the container. */
export const SCENARIO_SITE = 'https://moodle.example.edu';

const SEED_SCRIPT = fileURLToPath(new URL('./seed.php', import.meta.url));
const LABEL = 'moodle-mcp-e2e';
const DB_PASSWORD = 'moodle';
const ADMIN_PASSWORD = 'Admin-pass-1!';

export interface RunningMoodle {
  /** Loopback port on which the container's web server listens. */
  port: number;
  /** Name of the PostgreSQL container, for `psql`. */
  database: string;
  seed: Seed;
  stop(): Promise<void>;
}

async function docker(...args: string[]): Promise<string> {
  const { stdout } = await run('docker', args, { maxBuffer: 16 * 1024 * 1024 });
  return stdout.trim();
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(what: string, timeoutMs: number, ready: () => Promise<boolean>): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await ready().catch(() => false)) return;
    await sleep(2_000);
  }
  throw new Error(`${what} was not ready after ${timeoutMs / 1000}s`);
}

/**
 * Starts a PostgreSQL and a Moodle container, waits for Moodle to be installed, and fills it with the scenario
 * data (`seed.php`). Takes a minute or two: Moodle installs itself on first start.
 *
 * `E2E_MOODLE_DOCKER_ARGS` adds `docker run` arguments for the Moodle container (space separated), for
 * machines that need a CA bundle or a proxy to let Moodle's start-up script fetch its PHP dependencies.
 */
export async function startMoodle(): Promise<RunningMoodle> {
  const id = randomBytes(4).toString('hex');
  const network = `${LABEL}-${id}`;
  const dbName = `${LABEL}-db-${id}`;
  const webName = `${LABEL}-web-${id}`;
  const label = ['--label', `${LABEL}=1`];

  const stop = async () => {
    await run('docker', ['rm', '-f', '-v', webName, dbName]).catch(() => undefined);
    await run('docker', ['network', 'rm', network]).catch(() => undefined);
  };

  try {
    await docker('network', 'create', ...label, network);
    await docker(
      ...['run', '-d', '--name', dbName, '--network', network, ...label],
      ...['-e', 'POSTGRES_USER=moodle', '-e', `POSTGRES_PASSWORD=${DB_PASSWORD}`, '-e', 'POSTGRES_DB=moodle'],
      POSTGRES_IMAGE,
    );
    const extra = (process.env.E2E_MOODLE_DOCKER_ARGS ?? '').split(/\s+/).filter(Boolean);
    await docker(
      ...['run', '-d', '--name', webName, '--network', network, ...label, '-p', '127.0.0.1::8080'],
      ...['-e', 'DB_TYPE=pgsql', '-e', `DB_HOST=${dbName}`, '-e', 'DB_NAME=moodle'],
      ...['-e', 'DB_USER=moodle', '-e', `DB_PASS=${DB_PASSWORD}`],
      // The site's public address is https; the container itself only speaks http behind the forwarder.
      ...['-e', `SITE_URL=${SCENARIO_SITE}`, '-e', 'SSLPROXY=true'],
      ...['-e', 'MOODLE_USERNAME=admin', '-e', `MOODLE_PASSWORD=${ADMIN_PASSWORD}`],
      // No background cron: it would write settings and queue jobs while the read-only scenario counts rows.
      // The install and seed work it would do is run once below instead.
      ...['-e', 'RUN_CRON_TASKS=false'],
      ...extra,
      MOODLE_IMAGE,
    );
    const mapping = await docker('port', webName, '8080/tcp');
    const port = Number(/:(\d+)$/m.exec(mapping)?.[1]);
    if (!port) throw new Error(`Cannot read the published port from "${mapping}"`);

    await waitFor('Moodle', 8 * 60_000, async () => {
      const res = await sendToContainer(port, new URL(SCENARIO_SITE).host, '/login/index.php');
      return res.status === 200;
    });

    await docker('cp', SEED_SCRIPT, `${webName}:/tmp/seed.php`);
    // php-fpm runs as `nobody`; files the script creates under moodledata must belong to that user.
    const output = await docker('exec', '-u', 'nobody', webName, 'php', '/tmp/seed.php');
    const line = output.split('\n').find((l) => l.startsWith('SEED '));
    if (!line) throw new Error(`The seed script printed no result:\n${output.slice(-2000)}`);
    // A fresh site's cron has first-run work (settings, queued jobs from the seed). Do it now, once.
    for (let pass = 0; pass < 2; pass++) {
      await docker(
        'exec',
        '-u',
        'nobody',
        webName,
        'php',
        '/var/www/html/admin/cli/cron.php',
        '--keep-alive=0',
      );
    }
    return { port, database: dbName, seed: JSON.parse(line.slice(5)) as Seed, stop };
  } catch (error) {
    const logs = await docker('logs', '--tail', '60', webName).catch(() => '');
    await stop();
    throw new Error(`Could not start Moodle: ${String(error)}\n${logs}`, { cause: error });
  }
}

/** Runs a query against Moodle's database and returns the rows as `|`-separated lines. For asserting what Moodle stored. */
export async function queryDatabase(database: string, sql: string): Promise<string> {
  return docker('exec', database, 'psql', '-U', 'moodle', '-d', 'moodle', '-At', '-c', sql);
}

/** Removes containers and networks that an interrupted run left behind. */
export async function removeLeftovers(): Promise<void> {
  const ids = await docker('ps', '-aq', '--filter', `label=${LABEL}`);
  if (ids) await run('docker', ['rm', '-f', '-v', ...ids.split('\n')]).catch(() => undefined);
  const networks = await docker('network', 'ls', '-q', '--filter', `label=${LABEL}`);
  if (networks) await run('docker', ['network', 'rm', ...networks.split('\n')]).catch(() => undefined);
}
