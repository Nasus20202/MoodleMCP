import { browserFixtures } from '@mcp-commons/e2e';

import { SITE_URL } from '../mock/data.ts';
import { mockSites } from '../mock/moodle.ts';

export const test = browserFixtures({
  name: 'moodle-mcp',
  network: () => mockSites().network,
  env: { MOODLE_URL: SITE_URL, ALLOWED_MOODLE_HOSTS: '*' },
});

export { expect } from '@mcp-commons/e2e';
