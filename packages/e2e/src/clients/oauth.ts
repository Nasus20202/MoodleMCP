import { approveAuthorization as approve, authorizationUrl } from '@mcp-commons/e2e';

import { ALICE } from '../mock/data.ts';

export { authorizationUrl };

/** Plays the user: opens the authorization URL, signs in on the consent page with the Moodle token and allows access. */
export const approveAuthorization = (authorizeUrl: string): Promise<void> =>
  approve(authorizeUrl, { fieldLabel: 'Moodle token or app link', credential: ALICE.token });
