<script lang="ts">
  import Shared from '@mcp-commons/web/components/ConnectStep.svelte';
  import { needsSiteHeader, normalizeSite } from '@moodle-mcp/shared';

  import { TOKEN_PLACEHOLDER } from '../lib/constants';
  import { session } from '../lib/session.svelte';
  import { snippetConfig } from '../lib/snippets';

  const apiUrl = $derived(
    needsSiteHeader(session.site, session.defaultSite) ? normalizeSite(session.site) : undefined,
  );
</script>

<Shared
  config={snippetConfig}
  credential={session.token}
  {apiUrl}
  oauth={session.oauth}
  placeholder={TOKEN_PLACEHOLDER}
  labels={{
    apiLabel: 'Moodle site (change it from the default)',
    credentialLabel: 'Moodle token',
    apiHeader: 'Moodle site header',
  }}
>
  {#snippet note()}
    <p class="alert alert-note mt-5">
      🔒 Treat the token like a password. To revoke it, reset the “Moodle mobile web service” key under
      <em>Preferences → Security keys</em> in Moodle.
    </p>
  {/snippet}
</Shared>
