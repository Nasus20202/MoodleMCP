import * as z from 'zod/v4';

export { clientSeal, Lifetime, SealKind } from '@mcp-commons/worker';

/** The Moodle credentials every grant carries forward. */
const credentials = { token: z.string().min(1), site: z.string().min(1) };

export const codeSeal = z.object({
  ...credentials,
  clientId: z.string(),
  redirectUri: z.string(),
  challenge: z.string(),
});

export const accessSeal = z.object(credentials);

export const refreshSeal = z.object({ ...credentials, clientId: z.string() });

export type Credentials = z.output<typeof accessSeal>;
