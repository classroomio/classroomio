<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockHeader from '../primitives/block-header.svelte';
  import SiteIcon from '../primitives/site-icon.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'faq'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const open = new SvelteSet<string>();
  const items = $derived(props.items ?? []);

  function toggle(itemId: string) {
    if (open.has(itemId)) {
      open.delete(itemId);

      return;
    }

    if (!props.allowMultiple) open.clear();
    open.add(itemId);
  }
</script>

{#snippet list()}
  {#if items.length > 0}
    <div>
      {#each items as item, index (item.id)}
        {#if item.group && item.group !== items[index - 1]?.group}
          <p class={cn(t.eyebrow, 'ui:mb-2 ui:mt-6 ui:first:mt-0')}>{item.group}</p>
        {/if}
        <div class={t.faqItem}>
          <h3 class="ui:m-0">
            <button
              type="button"
              class={t.faqQuestion}
              aria-expanded={open.has(item.id)}
              aria-controls={'faq-' + id + '-' + item.id}
              onclick={() => toggle(item.id)}
            >
              <span>{item.question}</span>
              <SiteIcon
                name="chevron-down"
                class={cn('ui:size-4 ui:shrink-0 ui:transition-transform', open.has(item.id) && 'ui:rotate-180')}
              />
            </button>
          </h3>
          {#if open.has(item.id)}
            <div id={'faq-' + id + '-' + item.id} role="region" class={t.faqAnswer}>{item.answer}</div>
          {/if}
        </div>
      {/each}
    </div>
  {:else if ctx.editing}
    <p class={t.body}>{ctx.label('placeholderText')}</p>
  {/if}
{/snippet}

{#if variant === 'split'}
  <div class="ui:grid ui:gap-10 ui:@[900px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
    <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />
    {@render list()}
  </div>
{:else}
  <div class="ui:mx-auto ui:flex ui:max-w-3xl ui:flex-col ui:gap-8">
    <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} align="center" />
    {@render list()}
  </div>
{/if}
