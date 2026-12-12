<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import RichText from '../primitives/rich-text.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'rich-text'> = $props();

  const ctx = getSiteRenderContext();

  const alignClass = $derived(
    props.align === 'center' ? 'ui:text-center' : props.align === 'right' ? 'ui:text-right' : 'ui:text-left'
  );
</script>

{#if props.html?.trim()}
  <RichText html={props.html} class={cn(ctx.tokens.body, 'ui:text-base', alignClass)} />
{:else if ctx.editing}
  <p class={cn(ctx.tokens.body, alignClass)}>{ctx.label('placeholderText')}</p>
{/if}
