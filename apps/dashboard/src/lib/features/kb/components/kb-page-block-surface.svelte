<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '@cio/ui/tools';

  interface Props {
    ref?: HTMLElement;
    hidden?: boolean;
    editing?: boolean;
    /** Blocks to highlight because they changed since lessons cited the page. */
    changedBlockIds?: string[];
    children: Snippet;
  }

  let { ref = $bindable(), hidden = false, editing = false, changedBlockIds = [], children }: Props = $props();

  function markChangedBlocks(root: HTMLElement, blockIds: Set<string>) {
    for (const element of root.querySelectorAll<HTMLElement>('[data-block-item]')) {
      const isChanged = blockIds.has(element.dataset.blockId ?? '');
      if (isChanged !== element.hasAttribute('data-kb-changed')) {
        element.toggleAttribute('data-kb-changed', isChanged);
      }
    }
  }

  $effect(() => {
    const root = ref;
    const blockIds = new Set(changedBlockIds);
    if (!root) return;

    markChangedBlocks(root, blockIds);
    if (blockIds.size === 0) return;

    const observer = new MutationObserver(() => markChangedBlocks(root, blockIds));
    observer.observe(root, { childList: true, subtree: true });

    return () => observer.disconnect();
  });
</script>

<div
  bind:this={ref}
  class={hidden ? 'sr-only' : cn('kb-pages-block-surface', editing && 'kb-pages-block-surface-editing')}
>
  {@render children()}
</div>

<style>
  :global(.kb-pages-block-surface [data-block-item][data-kb-changed]) {
    background: rgb(254 243 199 / 0.55);
    box-shadow: inset 3px 0 0 rgb(245 158 11);
    border-radius: 6px;
  }

  :global(.kb-pages-block-surface [data-block-item]) {
    background: transparent;
    border-radius: 0;
  }

  :global(.kb-pages-block-surface) {
    margin-inline: -0.75rem;
  }

  :global(.kb-pages-block-surface-editing) {
    margin-inline: -1.5rem;
  }

  @media (min-width: 640px) {
    :global(.kb-pages-block-surface-editing) {
      margin-inline: -2rem;
    }
  }

  :global(.kb-pages-block-surface [data-block-item] > div:first-child:has([data-block-id], svg)) {
    position: absolute;
    top: 0.125rem;
    left: -3.5rem;
    width: 3.25rem;
    justify-content: flex-end;
    gap: 0;
    padding: 0;
    opacity: 0;
    transition: opacity 120ms;
  }

  :global(.kb-pages-block-surface [data-block-item]:hover > div:first-child),
  :global(.kb-pages-block-surface [data-block-item]:focus-within > div:first-child) {
    opacity: 1;
  }

  :global(.kb-pages-block-surface [data-block-item] > div:first-child span) {
    display: none;
  }

  :global(.kb-pages-block-surface [data-block-item] > div:first-child > div:last-child) {
    margin-left: 0;
  }

  :global(.kb-pages-block-surface [class*='ui:mb-4'][class*='ui:rounded-lg'][class*='ui:border']) {
    display: none;
  }

  :global(.kb-pages-block-surface [data-block-item] [class*='min-h-[250px]']) {
    min-height: 0;
  }

  :global(.kb-pages-block-surface .tiptap) {
    font-size: 16px;
    line-height: 1.65;
  }

  :global(.kb-pages-block-surface .tiptap h1) {
    margin-top: 1.75rem;
    font-size: 26px;
    line-height: 1.3;
  }

  :global(.kb-pages-block-surface .tiptap h2) {
    margin-top: 1.625rem;
    font-size: 22px;
    line-height: 1.35;
  }

  :global(.kb-pages-block-surface .tiptap h3) {
    margin-top: 1rem;
    font-size: 18px;
    line-height: 1.4;
  }

  :global(.kb-pages-block-surface .tiptap > :first-child) {
    margin-top: 0;
  }
</style>
