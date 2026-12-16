import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import type { Seed } from './seed.ts';

const run = promisify(execFile);

/** The address Moodle believes it has. The Worker is configured with it; the forwarder maps it to the container. */
export const SCENARIO_SITE = 'https://moodle.example.edu';

const COMPOSE_FILE = fileURLToPath(new URL('./docker-compose.yaml', import.meta.url));
const SEED_SCRIPT = fileURLToPath(new URL('./seed.php', import.meta.url));
const LABEL = 'moodle-mcp-e2e';

export interface RunningMoodle {
  /** Loopback port on which the container's web server listens. */
  port: number;
  /** The compose project, for `queryDatabase`. */
  project: string;
  seed: Seed;
  stop(): Promise<void>;
}

/** `docker compose` arguments for one project. `E2E_MOODLE_COMPOSE_OVERRIDE` names an extra file merged over ours. */
function composeArgs(project: string): string[] {
  const override = process.env.E2E_MOODLE_COMPOSE_OVERRIDE;
  return ['compose', '-p', project, '-f', COMPOSE_FILE, ...(override ? ['-f', override] : [])];
}

async function compose(project: string, ...args: string[]): Promise<string> {
  const { stdout } = await run('docker', [...composeArgs(project), ...args], {
    env: { ...process.env, SCENARIO_SITE },
    maxBuffer: 16 * 1024 * 1024,
  });
  return stdout.trim();
}

/**
 * Starts PostgreSQL and Moodle with `docker-compose.yaml`, waits until Moodle has installed itself, and fills it with the
 * scenario data (`seed.php`). Takes a minute or two.
 *
 * Set `E2E_MOODLE_COMPOSE_OVERRIDE` to a compose file for machines that need more, such as a CA bundle or a proxy
 * for Moodle's start-up script, which fetches its PHP dependencies.
 */
export async function startMoodle(): Promise<RunningMoodle> {
  const project = `${LABEL}-${randomBytes(4).toString('hex')}`;
  const stop = async () => {
    await compose(project, 'down', '--volumes', '--remove-orphans', '--timeout', '5').catch(() => undefined);
  };

  try {
    // --wait returns once both healthchecks pass: Moodle's is the finished installation.
    await compose(project, 'up', '--detach', '--wait', '--wait-timeout', '480');
    const mapping = await compose(project, 'port', 'web', '8080');
    const port = Number(/:(\d+)$/m.exec(mapping)?.[1]);
    if (!port) throw new Error(`Cannot read the published port from "${mapping}"`);

    await compose(project, 'cp', SEED_SCRIPT, 'web:/tmp/seed.php');
    // php-fpm runs as `nobody`; files the script creates under moodledata must belong to that user.
    const output = await compose(project, 'exec', '-T', '-u', 'nobody', 'web', 'php', '/tmp/seed.php');
    const line = output.split('\n').find((l) => l.startsWith('SEED '));
    if (!line) throw new Error(`The seed script printed no result:\n${output.slice(-2000)}`);

    // A fresh site's cron has first-run work (settings, queued jobs from the seed). Do it now, once.
    for (let pass = 0; pass < 2; pass++) {
      await compose(
        project,
        ...['exec', '-T', '-u', 'nobody', 'web', 'php', '/var/www/html/admin/cli/cron.php', '--keep-alive=0'],
      );
    }
    return { port, project, seed: JSON.parse(line.slice(5)) as Seed, stop };
  } catch (error) {
    const logs = await compose(project, 'logs', '--tail', '60', 'web').catch(() => '');
    await stop();
    throw new Error(`Could not start Moodle: ${String(error)}\n${logs}`, { cause: error });
  }
}

/** Runs a query against Moodle's database and returns the rows as `|`-separated lines. For asserting what Moodle stored. */
export function queryDatabase(project: string, sql: string): Promise<string> {
  return compose(project, 'exec', '-T', 'db', 'psql', '-U', 'moodle', '-d', 'moodle', '-At', '-c', sql);
}

/** Removes containers and networks that an interrupted run left behind. */
export async function removeLeftovers(): Promise<void> {
  const ids = async (...args: string[]) =>
    (await run('docker', [...args, '-q'])).stdout.split('\n').filter(Boolean);
  const containers = await ids('ps', '-a', '--filter', `label=${LABEL}`);
  if (containers.length > 0) await run('docker', ['rm', '-f', '-v', ...containers]).catch(() => undefined);
  // Compose names its networks after the project.
  const networks = await ids('network', 'ls', '--filter', `name=${LABEL}-`);
  if (networks.length > 0) await run('docker', ['network', 'rm', ...networks]).catch(() => undefined);
}
