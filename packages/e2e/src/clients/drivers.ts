import { clientDrivers, installed } from '@mcp-commons/e2e';

export const DRIVERS = clientDrivers({ name: 'moodle', credentialEnvVar: 'MOODLE_TOKEN' });

export { installed };
export type { ClientDriver, ClientRun } from '@mcp-commons/e2e';
