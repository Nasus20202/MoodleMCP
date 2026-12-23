import { registerTools as sharedRegisterTools, type ToolErrors } from '@mcp-commons/worker';
import type { McpServer } from '@modelcontextprotocol/server';

import { MoodleError, MoodleTransportError } from '../moodle/errors.ts';
import type { ToolContext } from './define.ts';
import { TOOLS } from './definitions.ts';

/** How the shared registry recognises Moodle's errors, for the logs and for what the model is told. */
export const errors: ToolErrors = {
  kind: (error) => {
    if (error instanceof MoodleError) return error.code;
    if (error instanceof MoodleTransportError) return 'transport';
    return 'internal';
  },
  isReportable: (error): error is Error =>
    error instanceof MoodleError || error instanceof MoodleTransportError,
};

/** Registers every tool on `server`; each call acts on behalf of `context.client`'s token owner. */
export function registerTools(server: McpServer, context: ToolContext): void {
  sharedRegisterTools<unknown>(server, context, TOOLS, errors);
}
