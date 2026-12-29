<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '@cio/ui/tools';

  interface Props {
    ref?: HTMLElement;
    hidden?: boolean;
    editing?: boolean;
    /** Highlights open comment threads while a teammate reads the page. Readers outside the team never see them. */
    showComments?: boolean;
    /** Blocks to highlight because they changed since lessons cited the page. */
    changedBlockIds?: string[];
    children: Snippet;
  }

  let {
    ref = $bindable(),
    hidden = false,
    editing = false,
    showComments = false,
    changedBlockIds = [],
    children
  }: Props = $props();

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
  class={hidden
    ? 'sr-only'
    : cn(
        'kb-pages-block-surface',
        editing && 'kb-pages-block-surface-editing',
        showComments && 'kb-pages-block-surface-comments'
      )}
>
  {@render children()}
</div>

<style>
  :global(.kb-pages-block-surface [data-block-id] :is(h1, h2, h3, h4, h5, h6)) {
    scroll-margin-top: 1.5rem;
  }

  :global(.kb-pages-block-surface [data-block-item][data-kb-changed]) {
    background: linear-gradient(rgb(245 158 11 / 0.6), rgb(245 158 11 / 0.6)) left / 2px 100% no-repeat;
  }

  :global(.kb-pages-block-surface) {
    margin-inline: -0.75rem;
  }

  :global(.kb-pages-block-surface-editing) {
    margin-inline: -2.25rem;
  }

  @media (min-width: 640px) {
    :global(.kb-pages-block-surface-editing) {
      margin-inline: -2.75rem;
    }
  }

  :global(
    .kb-pages-block-surface-editing .tiptap:not(:focus) > p:last-child:has(> .ProseMirror-trailingBreak:only-child)
  ) {
    display: none;
  }

  :global(.kb-pages-block-surface .tiptap > :last-child),
  :global(
    .kb-pages-block-surface-editing .tiptap:not(:focus) > :has(+ p:last-child > .ProseMirror-trailingBreak:only-child)
  ) {
    margin-bottom: 0;
  }

  :global(.kb-pages-block-surface [class*='ui:mb-4'][class*='ui:rounded-lg'][class*='ui:border']) {
    display: none;
  }

  :global(.kb-pages-block-surface [data-block-item] [class*='min-h-[250px]']) {
    min-height: 0;
  }

  :global(.kb-pages-block-surface .lesson-note.prose) {
    font-size: 1rem;
    line-height: 1.65;
  }

  :global(.kb-pages-block-surface .lesson-note.prose :is(p, li, blockquote)) {
    line-height: 1.65;
  }

  :global(.kb-pages-block-surface .lesson-note.prose p) {
    margin-bottom: 0.75em;
  }

  :global(.kb-pages-block-surface .lesson-note.prose :is(h1, h2, h3, h4)) {
    margin-top: 1.6em;
    margin-bottom: 0.45em;
    font-weight: 600;
    letter-spacing: -0.01em;
  }

  :global(.kb-pages-block-surface .lesson-note.prose h1) {
    font-size: 1.5rem;
  }

  :global(.kb-pages-block-surface .lesson-note.prose h2) {
    font-size: 1.375rem;
  }

  :global(.kb-pages-block-surface .lesson-note.prose h3) {
    font-size: 1.125rem;
  }

  :global(.kb-pages-block-surface .lesson-note.prose h4) {
    font-size: 1rem;
  }

  :global(.kb-pages-block-surface .lesson-note.prose :is(ul, ol)) {
    margin-bottom: 0.75em;
  }

  :global(.kb-pages-block-surface .lesson-note.prose li) {
    margin-bottom: 0.3em;
  }

  :global(.kb-pages-block-surface .lesson-note.prose li > p) {
    margin-bottom: 0;
  }

  :global(.kb-pages-block-surface .lesson-note.prose > :first-child) {
    margin-top: 0;
  }

  :global(.kb-pages-block-surface-comments .lesson-note .kb-page-comment-mark) {
    background-color: #fef9c3;
    box-decoration-break: clone;
    -webkit-box-decoration-break: clone;
    cursor: pointer;
  }

  :global(.kb-pages-block-surface-comments .lesson-note .kb-page-comment-mark.kb-page-comment-mark-active) {
    background-color: #fde68a;
    outline: 2px solid #facc15;
    outline-offset: 1px;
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
