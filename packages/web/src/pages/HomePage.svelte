<script lang="ts">
  import AgentSetup from '@mcp-commons/web/components/AgentSetup.svelte';
  import Step from '@mcp-commons/web/components/Step.svelte';
  import ToolList from '@mcp-commons/web/components/ToolList.svelte';
  import { agentPrompt } from '@mcp-commons/web/lib/snippets.ts';
  import { needsSiteHeader, normalizeSite } from '@moodle-mcp/shared';
  import { onMount } from 'svelte';

  import ConnectStep from '../components/ConnectStep.svelte';
  import PageLayout from '../components/PageLayout.svelte';
  import TokenStep from '../components/TokenStep.svelte';
  import { fetchTools } from '../lib/api';
  import { loadDefaultSite, session } from '../lib/session.svelte';
  import { snippetConfig } from '../lib/snippets';

  onMount(() => {
    loadDefaultSite().catch(() => {
      // the site field stays empty; the user can type their Moodle URL
    });
  });

  const prompt = $derived(
    agentPrompt(snippetConfig, {
      apiUrl: needsSiteHeader(session.site, session.defaultSite) ? normalizeSite(session.site) : undefined,
    }),
  );
</script>

<PageLayout>
  <Step n={1} title="Get your token"><TokenStep /></Step>
  <Step n={2} title="Add it to your agent">
    <AgentSetup config={snippetConfig} {prompt} />
    <div class="my-8 flex items-center gap-3 text-xs tracking-wide text-slate-500 uppercase">
      <span class="h-px flex-1 bg-slate-200 dark:bg-slate-700"></span>
      or add it by hand
      <span class="h-px flex-1 bg-slate-200 dark:bg-slate-700"></span>
    </div>
    <ConnectStep />
  </Step>
  <Step n={3} title="What your agent can do"><ToolList {fetchTools} /></Step>
</PageLayout>
