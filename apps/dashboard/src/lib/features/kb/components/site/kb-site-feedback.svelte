<script lang="ts">
  import ThumbsDownIcon from '@lucide/svelte/icons/thumbs-down';
  import ThumbsUpIcon from '@lucide/svelte/icons/thumbs-up';
  import { t } from '$lib/utils/functions/translations';
  import { KbSiteFeedbackApi } from '../../api/kb-site-feedback.svelte';

  type Props = {
    siteName: string;
    kbPageId: string;
    kbPageSlug: string;
    preview?: boolean;
  };

  let { siteName, kbPageId, kbPageSlug, preview = false }: Props = $props();

  const feedbackApi = new KbSiteFeedbackApi();

  $effect(() => {
    if (!preview) feedbackApi.restore(kbPageId);
  });

  function answer(helpful: boolean) {
    if (preview) return;

    void feedbackApi.send({ siteName, kbPageId, kbPageSlug, helpful });
  }
</script>

{#snippet choice(helpful: boolean)}
  {@const selected = feedbackApi.answer === helpful}
  <button
    type="button"
    class="inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-[13px] transition-colors {selected
      ? 'border-[var(--landing-accent)] text-[var(--landing-accent)]'
      : 'border-[var(--landing-border)] text-[var(--landing-fg)] hover:bg-[var(--landing-card-soft)]'}"
    aria-pressed={selected}
    disabled={feedbackApi.isLoading}
    onclick={() => answer(helpful)}
  >
    {#if helpful}
      <ThumbsUpIcon class="custom size-3.5" />
      {$t('kb.site.feedback.yes')}
    {:else}
      <ThumbsDownIcon class="custom size-3.5" />
      {$t('kb.site.feedback.no')}
    {/if}
  </button>
{/snippet}

<div class="mt-10 flex flex-wrap items-center gap-3 border-t border-[var(--landing-border)] pt-5 text-[13px]">
  <span class="text-[var(--landing-fg-muted)]">{$t('kb.site.feedback.question')}</span>
  <div class="flex gap-2">
    {@render choice(true)}
    {@render choice(false)}
  </div>
  {#if feedbackApi.answer !== null}
    <span class="text-[var(--landing-fg-muted)]" role="status">{$t('kb.site.feedback.thanks')}</span>
  {/if}
</div>
