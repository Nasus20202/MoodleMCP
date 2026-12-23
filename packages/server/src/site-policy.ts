import { ApiPolicy } from '@mcp-commons/worker';
import { normalizeSite } from '@moodle-mcp/shared';

import type { AppConfig } from './config.ts';

export { ANY_HOST, ApiNotAllowedError as SiteNotAllowedError } from '@mcp-commons/worker';

/**
 * Decides which Moodle sites a caller may point the server at. Without it, a caller-supplied URL
 * would turn the Worker into an open HTTP proxy. A Moodle site keeps its path (`/2025`) and no trailing slash.
 */
export class SitePolicy extends ApiPolicy {
  constructor(config: Pick<AppConfig, 'moodleUrl' | 'allowedHosts' | 'allowInsecureSites'>) {
    super({
      apiUrl: config.moodleUrl,
      allowedHosts: config.allowedHosts,
      allowInsecureApis: config.allowInsecureSites,
      label: 'Moodle',
      normalize: normalizeSite,
    });
  }
}
