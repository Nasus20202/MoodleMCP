import { type AppConfig as SharedConfig, configLoader } from '@mcp-commons/worker';

/** Default Moodle site. */
export const DEFAULT_MOODLE_URL = 'https://enauczanie.pg.edu.pl/2025';

export { ANY_HOST } from '@mcp-commons/worker';

/** The Worker's settings: the shared ones, with Moodle's name for the default site. */
export interface AppConfig extends Omit<SharedConfig, 'apiUrl' | 'allowInsecureApis'> {
  /** Default Moodle site; callers may override it with the site header. */
  moodleUrl: string;
  /** Permit http and non-public hosts. For tests and local development only. */
  allowInsecureSites: boolean;
}

const load = configLoader({
  apiUrlVar: 'MOODLE_URL',
  defaultApiUrl: DEFAULT_MOODLE_URL,
  allowedHostsVar: 'ALLOWED_MOODLE_HOSTS',
});

/** Reads and validates the Worker's environment bindings. Throws with a readable message when invalid. */
export function loadConfig(env: Env | Record<string, string | undefined>): AppConfig {
  const { apiUrl, allowInsecureApis, ...rest } = load(env as Record<string, string | undefined>);
  return { ...rest, moodleUrl: apiUrl, allowInsecureSites: allowInsecureApis };
}
