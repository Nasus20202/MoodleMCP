<script lang="ts">
  import { needsSiteHeader, normalizeSite } from '@moodle-mcp/shared';

  import { llmsTxtUrl } from '../lib/constants';
  import { session } from '../lib/session.svelte';
  import { agentPrompt } from '../lib/snippets';
  import CopyButton from './CopyButton.svelte';

  const guide = llmsTxtUrl();
  const site = $derived(
    needsSiteHeader(session.site, session.defaultSite) ? normalizeSite(session.site) : undefined,
  );
  const prompt = $derived(agentPrompt({ site }));
</script>

<section>
  <h3 class="mb-1 font-semibold">Let your agent set it up</h3>
  <p class="muted mb-3">
    The quickest way if your agent can add MCP servers itself. Copy this prompt and paste it into the agent.
    It links to the setup guide for agents, <a
      class="link"
      href={guide}
      target="_blank"
      rel="noopener noreferrer"
    >
      llms.txt
    </a>, and it never contains your token: you keep the token in a temporary file that the agent reads
    through a shell command, or you sign in through OAuth.
  </p>
  <pre
    class="w-full overflow-x-auto rounded-lg bg-slate-100 p-3 text-xs whitespace-pre-wrap dark:bg-slate-800">{prompt}</pre>
  <div class="mt-3">
    <CopyButton text={prompt} label="Copy prompt" block />
  </div>
</section>
