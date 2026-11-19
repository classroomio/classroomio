<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'eyebrow'> = $props();

  const ctx = getSiteRenderContext();

  const text = $derived(ctx.text(props.text, 'placeholderText'));
  const alignClass = $derived(
    props.align === 'center' ? 'ui:text-center' : props.align === 'right' ? 'ui:text-right' : 'ui:text-left'
  );
  const toneClass = $derived(
    props.tone === 'dark'
      ? 'ui:inline-block ui:bg-[var(--landing-dark-bg)] ui:text-[var(--landing-dark-fg)] ui:px-3 ui:py-1 ui:rounded-[var(--landing-radius-pill)]'
      : props.tone === 'accent'
        ? 'ui:inline-block ui:bg-[var(--landing-panel-bg-accent)] ui:px-3 ui:py-1 ui:rounded-[var(--landing-radius-pill)]'
        : ''
  );
</script>

{#if text}
  <div class={alignClass}>
    <p class={cn(ctx.tokens.eyebrow, toneClass)}>{text}</p>
  </div>
{/if}
