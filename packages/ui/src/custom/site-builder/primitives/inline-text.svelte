<script lang="ts">
  import { parseInlineText, type InlineNode } from './inline-text';

  let { text = '' }: { text?: string } = $props();

  const nodes = $derived(parseInlineText(text));
</script>

{#snippet render(items: InlineNode[])}
  {#each items as item, index (index)}
    {#if item.type === 'text'}
      {item.value}
    {:else if item.type === 'br'}
      <br />
    {:else if item.tag === 'strong'}
      <strong>{@render render(item.children)}</strong>
    {:else}
      <em>{@render render(item.children)}</em>
    {/if}
  {/each}
{/snippet}

{@render render(nodes)}
