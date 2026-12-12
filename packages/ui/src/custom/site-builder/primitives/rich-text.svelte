<script lang="ts">
  import { parseRichText, type RichNode } from './rich-text';

  let { html = '', class: className = '' }: { html?: string; class?: string } = $props();

  const nodes = $derived(parseRichText(html));
</script>

{#snippet render(items: RichNode[])}
  {#each items as item, index (index)}
    {#if item.type === 'text'}
      {item.value}
    {:else if item.type === 'br'}
      <br />
    {:else if item.tag === 'a'}
      <a href={item.href} rel="noopener noreferrer" class="ui:underline ui:underline-offset-2"
        >{@render render(item.children)}</a
      >
    {:else if item.tag === 'strong'}
      <strong>{@render render(item.children)}</strong>
    {:else if item.tag === 'em'}
      <em>{@render render(item.children)}</em>
    {:else if item.tag === 'ul'}
      <ul class="ui:my-3 ui:list-disc ui:pl-6">{@render render(item.children)}</ul>
    {:else if item.tag === 'ol'}
      <ol class="ui:my-3 ui:list-decimal ui:pl-6">{@render render(item.children)}</ol>
    {:else if item.tag === 'li'}
      <li>{@render render(item.children)}</li>
    {:else}
      <p class="ui:my-3 ui:first:mt-0 ui:last:mb-0">{@render render(item.children)}</p>
    {/if}
  {/each}
{/snippet}

<div class={className}>
  {@render render(nodes)}
</div>
