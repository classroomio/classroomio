<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { mode } from '@cio/ui/base/dark-mode';
  import { Skeleton } from '@cio/ui/base/skeleton';

  import type { ZapierSignUp } from '$features/automation/utils/types';
  import { loadZapierElements } from '$features/automation/utils/zapier-elements';
  import { ZAPIER_EMBED_TEMPLATES } from '$features/automation/utils/zapier-utils';

  interface Props {
    clientId: string;
    signUp: ZapierSignUp;
    fallback: Snippet;
  }

  let { clientId, signUp, fallback }: Props = $props();

  let loadState = $state<'loading' | 'ready' | 'failed'>('loading');

  const theme = $derived(mode.current === 'dark' ? 'dark' : 'light');

  onMount(() => {
    loadZapierElements(document)
      .then(() => {
        loadState = 'ready';
      })
      .catch(() => {
        loadState = 'failed';
      });
  });
</script>

{#if loadState === 'failed'}
  {@render fallback()}
{:else}
  {#if loadState === 'loading'}
    <Skeleton class="h-96 w-full" data-testid="zapier-workflow-embed-loading" />
  {/if}
  <zapier-workflow
    client-id={clientId}
    {theme}
    intro-copy-display="show"
    app-search-bar-display="show"
    manage-zaps-display="show"
    guess-zap-display="show"
    template-ids={ZAPIER_EMBED_TEMPLATES.ids}
    template-limit={ZAPIER_EMBED_TEMPLATES.limit}
    template-cta-display="show"
    sign-up-email={signUp.email}
    sign-up-first-name={signUp.firstName}
    sign-up-last-name={signUp.lastName}
    data-testid="zapier-workflow-embed"
  ></zapier-workflow>
{/if}
