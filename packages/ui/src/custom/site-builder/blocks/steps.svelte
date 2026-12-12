<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import type { SiteBlockProps } from '../types';

  let { props, variant }: SiteBlockProps<'steps'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const items = $derived(props.items ?? []);
  const vertical = $derived(variant === 'vertical');
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />

  {#if items.length > 0}
    <ol
      class={cn(
        'ui:m-0 ui:grid ui:list-none ui:gap-8 ui:p-0',
        vertical ? 'ui:grid-cols-1' : 'ui:grid-cols-1 ui:@[768px]:grid-cols-[repeat(auto-fit,minmax(180px,1fr))]'
      )}
    >
      {#each items as item, index (item.id)}
        <li class="ui:flex ui:gap-4 ui:@[768px]:data-[stack=true]:flex-col" data-stack={!vertical}>
          <span
            class="ui:inline-flex ui:size-10 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-full ui:bg-[var(--landing-accent)] ui:text-sm ui:font-semibold ui:text-[var(--landing-accent-fg)]"
          >
            {index + 1}
          </span>
          <div>
            {#if item.title}<h3 class={t.cardTitle}>{item.title}</h3>{/if}
            {#if item.text}<p class={t.cardText}>{item.text}</p>{/if}
          </div>
        </li>
      {/each}
    </ol>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
</div>
