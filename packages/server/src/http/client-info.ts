import { clientInfo as sharedClientInfo, clientInfoFrom as sharedClientInfoFrom } from '@mcp-commons/worker';

import { tokenFrom } from './auth.ts';

export {
  CLIENT_IP_HEADER,
  mcpClientFrom,
  type McpClientInfo,
  mcpMethodsFrom,
  newTraceId,
  tokenFingerprint,
} from '@mcp-commons/worker';

/** Reads the caller's IP, token fingerprint and user agent, using Moodle's token header. */
export const clientInfoFrom = (headers: Headers) => sharedClientInfoFrom(headers, tokenFrom);

/** Makes `ip`, `tokenId` and `userAgent` available to later middleware and routes as `c.get('client')`. */
export const clientInfo = () => sharedClientInfo(tokenFrom);
