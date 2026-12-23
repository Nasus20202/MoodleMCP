import { toolCatalog as sharedCatalog, type ToolInfo } from '@mcp-commons/worker';

import { TOOLS } from './definitions.ts';

/** The tools as the web UI shows them; derived from the same definitions MCP clients see. */
export const toolCatalog = (): ToolInfo[] => sharedCatalog(TOOLS);
