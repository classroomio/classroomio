<script lang="ts">
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import { getSiteRenderContext } from '../context';
  import SiteIcon from '../primitives/site-icon.svelte';

  let { contact }: { contact: TSiteChrome['floatingContact'] } = $props();

  const ctx = getSiteRenderContext();

  const href = $derived(ctx.href(contact.link));
  const label = $derived(contact.label || ctx.label('contactOpen'));
  const icon = $derived(
    contact.channel === 'phone' ? 'phone' : contact.channel === 'link' ? 'message-square' : 'message-circle'
  );
</script>

{#if contact.enabled && href}
  <a
    {href}
    aria-label={label}
    class="ui:group ui:fixed ui:bottom-5 ui:right-5 ui:z-40 ui:flex ui:items-center ui:gap-2 ui:rounded-[var(--landing-radius-pill)] ui:bg-[var(--landing-button-primary-bg)] ui:px-4 ui:py-3 ui:text-[var(--landing-button-primary-fg)] ui:no-underline ui:shadow-lg ui:transition-transform ui:hover:-translate-y-0.5 ui:focus-visible:outline-2 ui:focus-visible:outline-offset-2"
  >
    <SiteIcon name={icon} class="ui:size-5" />
    <span class="ui:hidden ui:text-sm ui:font-medium ui:group-hover:inline ui:group-focus-visible:inline">{label}</span>
  </a>
{/if}
