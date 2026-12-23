import { errorHandler as sharedErrorHandler, type ErrorKinds, type Logger } from '@mcp-commons/worker';
import { LinkError } from '@moodle-mcp/shared';

import { MoodleError, MoodleTransportError } from '../moodle/errors.ts';
import { SiteNotAllowedError } from '../site-policy.ts';

export { HttpError, jsonError } from '@mcp-commons/worker';

/** How the shared error handler recognises Moodle's errors, so it answers with the right status. */
const kinds: ErrorKinds = {
  isApiError: (error) => error instanceof MoodleError,
  isTransportError: (error) => error instanceof MoodleTransportError,
  isNotAllowedError: (error) => error instanceof SiteNotAllowedError,
  isBadRequestError: (error): error is Error => error instanceof LinkError,
};

/** Turns thrown errors into JSON error responses; unexpected ones are logged and reported opaquely. */
export const errorHandler = (logger: Logger) => sharedErrorHandler(logger, kinds);
