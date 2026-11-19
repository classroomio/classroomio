<script lang="ts">
  import type { TSiteAnnouncement } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import SiteIcon from '../primitives/site-icon.svelte';

  let { announcement }: { announcement: TSiteAnnouncement } = $props();

  const ctx = getSiteRenderContext();

  let dismissed = $state(false);

  const toneClass = $derived(
    announcement.tone === 'accent'
      ? 'ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)]'
      : announcement.tone === 'light'
        ? 'ui:bg-[var(--landing-bg-section)] ui:text-[var(--landing-fg)] ui:border-b ui:border-[var(--landing-border)]'
        : 'ui:bg-[var(--landing-dark-bg)] ui:text-[var(--landing-dark-fg)]'
  );
  const href = $derived(ctx.href(announcement.link));
  const visible = $derived(announcement.enabled && !dismissed && Boolean(announcement.text?.trim()));
</script>

{#if visible}
  <div
    class={cn('ui:relative ui:px-4 ui:py-2.5 ui:text-center ui:text-sm', toneClass)}
    role="region"
    aria-label={announcement.text}
  >
    <p class="ui:m-0 ui:flex ui:flex-wrap ui:items-center ui:justify-center ui:gap-x-3 ui:gap-y-1 ui:px-8">
      {#if announcement.badge}
        <span
          class="ui:rounded-[var(--landing-radius-pill)] ui:bg-current/15 ui:px-2 ui:py-0.5 ui:text-xs ui:font-semibold"
        >
          {announcement.badge}
        </span>
      {/if}
      <span>{announcement.text}</span>
      {#if href && announcement.linkLabel}
        <a {href} class="ui:inline-flex ui:items-center ui:gap-1 ui:font-semibold ui:underline ui:underline-offset-2">
          {announcement.linkLabel}
          <SiteIcon name="arrow-right" class="ui:size-3.5" />
        </a>
      {/if}
    </p>
    {#if announcement.dismissible}
      <button
        type="button"
        class="ui:absolute ui:right-3 ui:top-1/2 ui:-translate-y-1/2 ui:cursor-pointer ui:rounded ui:p-1 ui:opacity-70 ui:hover:opacity-100 ui:focus-visible:outline-2 ui:focus-visible:outline-offset-2"
        aria-label={ctx.label('dismiss')}
        onclick={() => (dismissed = true)}
      >
        <SiteIcon name="x" class="ui:size-4" />
      </button>
    {/if}
  </div>
{/if}
