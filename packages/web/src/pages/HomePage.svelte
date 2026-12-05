<script lang="ts">
  import { onMount } from 'svelte';

  import AgentSetup from '../components/AgentSetup.svelte';
  import ConnectStep from '../components/ConnectStep.svelte';
  import PageLayout from '../components/PageLayout.svelte';
  import Step from '../components/Step.svelte';
  import TokenStep from '../components/TokenStep.svelte';
  import ToolList from '../components/ToolList.svelte';
  import { loadDefaultSite } from '../lib/session.svelte';

  onMount(() => {
    loadDefaultSite().catch(() => {
      // the site field stays empty; the user can type their Moodle URL
    });
  });
</script>

<PageLayout>
  <Step n={1} title="Get your token"><TokenStep /></Step>
  <Step n={2} title="Add it to your agent">
    <AgentSetup />
    <div class="my-8 flex items-center gap-3 text-xs tracking-wide text-slate-500 uppercase">
      <span class="h-px flex-1 bg-slate-200 dark:bg-slate-700"></span>
      or add it by hand
      <span class="h-px flex-1 bg-slate-200 dark:bg-slate-700"></span>
    </div>
    <ConnectStep />
  </Step>
  <Step n={3} title="What your agent can do"><ToolList /></Step>
</PageLayout>
