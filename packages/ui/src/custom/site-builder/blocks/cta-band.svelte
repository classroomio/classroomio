<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import InlineText from '../primitives/inline-text.svelte';
  import SiteButton from '../primitives/site-button.svelte';
  import { backgroundClasses } from '../render/section-style';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'cta-band'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const title = $derived(ctx.text(props.title, 'placeholderTitle'));
  const buttons = $derived(props.buttons ?? []);
  const toneClass = $derived(
    props.tone === 'dark'
      ? backgroundClasses('dark')
      : props.tone === 'surface'
        ? 'ui:bg-[var(--landing-bg-section)] ui:border ui:border-[var(--landing-border)]'
        : backgroundClasses('accent')
  );
  const alignClass = $derived(
    props.align === 'left'
      ? 'ui:items-start ui:text-left'
      : props.align === 'right'
        ? 'ui:items-end ui:text-right'
        : 'ui:items-center ui:text-center'
  );
  const justify = $derived(
    props.align === 'left' ? 'ui:justify-start' : props.align === 'right' ? 'ui:justify-end' : 'ui:justify-center'
  );
</script>

<div class={cn('ui:rounded-[var(--landing-radius-card)] ui:px-6 ui:py-14 ui:@[768px]:px-14', toneClass)}>
  <div class={cn('ui:mx-auto ui:flex ui:max-w-3xl ui:flex-col ui:gap-5', alignClass)}>
    {#if title}
      <h2 class={cn(t.title, 'ui:text-3xl ui:@[768px]:text-4xl')}><InlineText text={title} /></h2>
    {/if}
    {#if props.text}<p class={cn(t.subtitle, 'ui:text-base')}>{props.text}</p>{/if}
    {#if buttons.length > 0}
      <div class={cn('ui:flex ui:flex-wrap ui:gap-3', justify)}>
        {#each buttons as button (button.id)}<SiteButton {button} />{/each}
      </div>
    {/if}
  </div>
</div>
