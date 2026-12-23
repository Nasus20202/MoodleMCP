import { type SnippetConfig } from '@mcp-commons/web/lib/snippets.ts';
import { SITE_HEADER } from '@moodle-mcp/shared';

/** What the setup page tells an agent to do, and the headers that carry the Moodle token and site. */
export const snippetConfig: SnippetConfig = {
  name: 'moodle',
  authHeader: 'Authorization',
  apiHeader: SITE_HEADER,
  credentialEnvVar: 'MOODLE_MCP_TOKEN',
  purpose: 'Moodle MCP server so you can read my Moodle courses, assignments, grades and forums',
  checkTool: 'list_courses',
  credentialWord: 'token',
  apiWord: 'Moodle site',
  signInCredential: 'token',
};
