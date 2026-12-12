<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { props, variant }: SiteBlockProps<'feature-grid'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const items = $derived(props.items ?? []);
  const columnClass = {
    2: 'ui:grid-cols-1 ui:@[640px]:grid-cols-2',
    3: 'ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[900px]:grid-cols-3',
    4: 'ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[900px]:grid-cols-4'
  };
  const framed = $derived(variant !== 'plain');
  const hairline = $derived(ctx.theme === 'quartz' && framed);
</script>

<div class="ui:flex ui:flex-col ui:gap-10">
  <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />

  {#if items.length > 0}
    <ul
      class={cn(
        'ui:m-0 ui:list-none ui:p-0',
        hairline ? t.cardGrid : 'ui:grid ui:gap-4',
        columnClass[props.columns ?? 3]
      )}
    >
      {#each items as item (item.id)}
        {@const href = ctx.href(item.link)}
        <li class={cn('ui:flex ui:flex-col ui:items-start ui:gap-4', framed ? t.card : 'ui:p-2')}>
          <span class={t.iconTile}><SiteIcon name={item.icon} /></span>
          <div>
            {#if item.title}
              <h3 class={t.cardTitle}>
                {#if href}
                  <a {href} class="ui:after:absolute ui:after:inset-0 ui:hover:underline">{item.title}</a>
                {:else}
                  {item.title}
                {/if}
              </h3>
            {/if}
            {#if item.text}<p class={t.cardText}>{item.text}</p>{/if}
          </div>
        </li>
      {/each}
    </ul>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
</div>
