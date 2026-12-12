<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { props, variant }: SiteBlockProps<'icon-list'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const columnClass = {
    1: 'ui:grid-cols-1',
    2: 'ui:grid-cols-1 ui:@[640px]:grid-cols-2',
    3: 'ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[900px]:grid-cols-3'
  };
  const items = $derived(props.items ?? []);
  const style = $derived(variant ?? 'plain');
</script>

{#if items.length > 0}
  <ul class={cn('ui:m-0 ui:grid ui:list-none ui:gap-4 ui:p-0', columnClass[props.columns ?? 1])}>
    {#each items as item (item.id)}
      <li class={cn('ui:flex ui:gap-4', style === 'cards' && t.card)}>
        {#if style === 'checks'}
          <span class={cn(t.iconTile, 'ui:size-6 ui:rounded-full')}><SiteIcon name="check" class="ui:size-3.5" /></span>
        {:else}
          <span class={t.iconTile}><SiteIcon name={item.icon} /></span>
        {/if}
        <div class="ui:min-w-0">
          {#if item.title}<p class={t.cardTitle}>{item.title}</p>{/if}
          {#if item.text}<p class={cn(t.cardText, !item.title && 'ui:mt-0')}>{item.text}</p>{/if}
        </div>
      </li>
    {/each}
  </ul>
{:else if ctx.editing}
  <p class={t.body}>{ctx.label('placeholderText')}</p>
{/if}
