<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';

  let { props, variant }: SiteBlockProps<'stats'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const items = $derived(props.items ?? []);
  const columnClass = $derived(
    items.length <= 2
      ? 'ui:grid-cols-2'
      : items.length === 3
        ? 'ui:grid-cols-1 ui:@[640px]:grid-cols-3'
        : 'ui:grid-cols-2 ui:@[900px]:grid-cols-4'
  );
</script>

{#if items.length > 0}
  <dl class={cn('ui:m-0 ui:grid ui:gap-6', columnClass)}>
    {#each items as item (item.id)}
      <div class={cn(variant === 'cards' ? t.card : 'ui:text-left')}>
        <dt class={t.statValue}>{item.value}</dt>
        <dd class={cn(t.statLabel, 'ui:m-0')}>{item.label}</dd>
      </div>
    {/each}
  </dl>
{:else if ctx.editing}
  <p class={t.body}>{ctx.label('placeholderText')}</p>
{/if}
