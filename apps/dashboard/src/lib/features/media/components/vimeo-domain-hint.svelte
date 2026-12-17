<script lang="ts">
  import { onDestroy } from 'svelte';
  import CheckIcon from '@lucide/svelte/icons/check';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';

  import { VIMEO_DOMAIN_PRIVACY_HELP_URL } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';

  const HINT_KEY = 'course.navItem.lessons.materials.tabs.video.add_video';
  const COPIED_DURATION_MS = 2000;

  const host = typeof window === 'undefined' ? '' : window.location.host;

  let hasCopied = $state(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  async function copyHost() {
    try {
      await navigator.clipboard.writeText(host);
    } catch {
      return;
    }

    hasCopied = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (hasCopied = false), COPIED_DURATION_MS);
  }

  onDestroy(() => clearTimeout(copiedTimer));
</script>

{#if host}
  <p class="ui:text-muted-foreground text-xs leading-relaxed" data-testid="media-vimeo-domain-hint">
    {$t(`${HINT_KEY}.vimeo_privacy_hint_prefix`)}
    <button
      type="button"
      onclick={copyHost}
      class="ui:bg-muted ui:text-foreground ui:hover:bg-muted/80 inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 align-baseline font-mono font-medium"
      aria-label={$t('media_manager.upload.add_media.links.vimeo.copy_domain', { host })}
      title={$t('media_manager.upload.add_media.links.vimeo.copy_domain', { host })}
    >
      {host}
      {#if hasCopied}
        <CheckIcon class="custom size-3 text-green-600" />
      {:else}
        <CopyIcon class="custom size-3" />
      {/if}
    </button>
    {$t(`${HINT_KEY}.vimeo_privacy_hint_suffix`)}
    <a
      href={VIMEO_DOMAIN_PRIVACY_HELP_URL}
      target="_blank"
      rel="noopener noreferrer"
      class="ui:text-primary inline-flex items-center gap-1 align-baseline hover:underline"
    >
      {$t('media_manager.upload.add_media.links.vimeo.privacy_help')}
      <ExternalLinkIcon class="custom size-3" />
    </a>
  </p>
{/if}
