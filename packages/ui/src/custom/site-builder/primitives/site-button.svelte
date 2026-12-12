<script lang="ts">
  import type { TSiteButton } from '@cio/utils/validation/site';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getSiteRenderContext } from '../context';
  import SiteIcon from './site-icon.svelte';

  let { button, size = 'lg' }: { button: TSiteButton; size?: 'sm' | 'md' | 'lg' } = $props();

  const ctx = getSiteRenderContext();

  const toneClass: Partial<Record<TSiteButton['variant'], string>> = {
    accent: 'ui:bg-[var(--landing-accent)] ui:text-[var(--landing-accent-fg)] ui:hover:opacity-90',
    light: 'ui:bg-[var(--landing-dark-fg)] ui:text-[var(--landing-dark-bg)] ui:border-transparent ui:hover:opacity-90',
    dark: 'ui:bg-[var(--landing-dark-bg)] ui:text-[var(--landing-dark-fg)] ui:border-transparent ui:hover:opacity-90'
  };

  const variant = $derived(
    button.variant === 'secondary' ? 'secondary' : button.variant === 'tertiary' ? 'tertiary' : 'primary'
  );
</script>

<LandingButton {variant} {size} href={ctx.href(button.link)} class={toneClass[button.variant] ?? ''}>
  {button.label}
  {#if button.icon}
    <SiteIcon name={button.icon} class="ui:size-4" />
  {/if}
</LandingButton>
