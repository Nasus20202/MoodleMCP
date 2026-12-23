<script lang="ts">
  import Shared from '@mcp-commons/web/components/PageLayout.svelte';
  import type { Snippet } from 'svelte';

  import { REPO_URL } from '../lib/constants';
  import Logo from './Logo.svelte';

  let { children }: { children: Snippet } = $props();
</script>

<Shared
  title="Moodle MCP"
  tagline="Let your AI agent read your courses, deadlines, grades and forums. Read-only, stateless, and your token never gets stored."
  repoUrl={REPO_URL}
  gradient="bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-800"
>
  {#snippet logo()}
    <Logo class="hidden size-32 shrink-0 drop-shadow-2xl sm:block lg:size-40" />
  {/snippet}
  {@render children()}
</Shared>
