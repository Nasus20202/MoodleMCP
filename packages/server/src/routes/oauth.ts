import { type AppEnv, ConsentRejection, oauthRoutes as sharedOAuthRoutes } from '@mcp-commons/worker';
import { classifyLink, decodeLaunchToken, LinkError, QRKind } from '@moodle-mcp/shared';
import type { Hono } from 'hono';
import * as z from 'zod/v4';

import type { Logger } from '../logger.ts';
import { MoodleClient } from '../moodle/client.ts';
import { MoodleError, MoodleTransportError } from '../moodle/errors.ts';
import { MoodleFunction } from '../moodle/functions.ts';
import type { Sealer } from '../oauth/sealer.ts';
import { codeSeal, type Credentials, refreshSeal } from '../oauth/types.ts';
import { SiteNotAllowedError, type SitePolicy } from '../site-policy.ts';

export { CONSENT_PATH, OAUTH_PATHS } from '@mcp-commons/worker';

const consentFields = z.object({ site: z.string().min(1), token: z.string().min(1) });

/**
 * A minimal, stateless OAuth 2.1 authorization server for MCP clients that cannot send a static header
 * (e.g. ChatGPT). The "login" is pasting a Moodle token; everything issued is a sealed blob that carries
 * that token, so nothing is stored. See `oauth/sealer.ts`.
 */
export function oauthRoutes(deps: {
  sealer: Sealer;
  policy: SitePolicy;
  fetch: typeof fetch;
  logger: Logger;
}): Hono<AppEnv> {
  const { sealer, policy, logger } = deps;

  return sharedOAuthRoutes<Credentials, z.output<typeof consentFields>>({
    sealer,
    logger,
    requestContext: () => ({ defaultSite: policy.defaultUrl }),
    consentFields,
    async verifyConsent({ site: requestedSite, token: rawToken }) {
      let token: string;
      // Set once the site passes the policy, so a rejection by Moodle is logged with the site it came from.
      let site: string | undefined;
      try {
        token = tokenFromInput(rawToken);
        site = policy.validate(requestedSite);
        await new MoodleClient({ baseUrl: site, token, fetch: deps.fetch, logger }).call(
          MoodleFunction.SiteInfo,
        );
      } catch (error) {
        const rejection = consentRejection(error);
        if (!rejection) throw error;
        throw new ConsentRejection(rejection.reason, rejection.message, { site });
      }
      return { grant: { token, site }, logFields: { site } };
    },
    codeSeal,
    refreshSeal,
    buildCode: (grant, request) =>
      ({
        ...grant,
        clientId: request.client_id,
        redirectUri: request.redirect_uri,
        challenge: request.code_challenge,
      }) satisfies z.input<typeof codeSeal>,
    clientIdOf: (decoded) => (decoded as { clientId: string }).clientId,
    grantFromCode: (decoded) => {
      const { token, site } = decoded as z.output<typeof codeSeal>;
      return { token, site };
    },
    grantFromRefresh: (decoded) => {
      const { token, site } = decoded as z.output<typeof refreshSeal>;
      return { token, site };
    },
  });
}

/** The reason logged and the message shown when a consent submission is sent back to the user. */
function consentRejection(error: unknown): { reason: string; message: string } | undefined {
  if (error instanceof LinkError) return { reason: 'bad_token', message: error.message };
  if (error instanceof SiteNotAllowedError) return { reason: 'site_not_allowed', message: error.message };
  if (error instanceof MoodleError)
    return { reason: 'moodle_rejected', message: 'Moodle rejected this token. Check it and the site.' };
  if (error instanceof MoodleTransportError)
    return { reason: 'moodle_unreachable', message: 'Could not reach that Moodle site.' };
  return undefined;
}

/** Accepts a raw token, or the moodlemobile://token=… link Moodle shows after a browser sign-in. */
function tokenFromInput(input: string): string {
  const text = input.trim();
  switch (classifyLink(text)) {
    case QRKind.Token:
      return decodeLaunchToken(text);
    case QRKind.Unknown:
      return text;
    default:
      throw new LinkError('That is a Moodle app link without a token. Paste the token itself.');
  }
}
