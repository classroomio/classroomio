<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'image'> = $props();

  const ctx = getSiteRenderContext();

  const ratioClass = {
    '16/9': 'ui:aspect-[16/9]',
    '4/3': 'ui:aspect-[4/3]',
    '1/1': 'ui:aspect-square',
    '3/2': 'ui:aspect-[3/2]',
    auto: ''
  };

  const href = $derived(ctx.href(props.link));
  const ratio = $derived(ratioClass[props.ratio ?? '16/9']);
</script>

{#snippet picture()}
  <img
    src={props.image?.url}
    alt={props.image?.alt ?? ''}
    loading="lazy"
    class={cn('ui:block ui:w-full ui:object-cover', ratio, props.ratio === 'auto' && 'ui:h-auto')}
  />
{/snippet}

{#if props.image?.url}
  <figure class="ui:m-0">
    <div class={ctx.tokens.media}>
      {#if href}
        <a {href}>{@render picture()}</a>
      {:else}
        {@render picture()}
      {/if}
    </div>
    {#if props.caption}
      <figcaption class={cn(ctx.tokens.body, 'ui:mt-2 ui:text-xs')}>{props.caption}</figcaption>
    {/if}
  </figure>
{:else if ctx.editing}
  <BlockEmpty message={ctx.label('imagePlaceholder')} class={ratio} />
{/if}
