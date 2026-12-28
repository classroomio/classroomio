<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import LinkIcon from '@lucide/svelte/icons/link';
  import XIcon from '@lucide/svelte/icons/x';
  import { UseClipboard } from '@cio/ui/hooks/use-clipboard.svelte';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { t } from '$lib/utils/functions/translations';
  import { readKbHeadingTargets } from '../utils/kb-heading-anchor-dom';

  type Props = {
    /** Element holding the page blocks whose headings get the button. */
    root: HTMLElement | null;
    /** The URL to copy for a heading's readable anchor. */
    buildUrl: (anchor: string) => string;
  };

  let { root, buildUrl }: Props = $props();

  const BUTTON_SIZE_PX = 24;
  const GAP_PX = 6;
  const HIDE_DELAY_MS = 150;
  const COPIED_MS = 1500;
  const HEADING_SELECTOR = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((tag) => `[data-block-id] ${tag}`).join(', ');

  let hovered = $state<{ element: HTMLElement; anchor: string; top: number; left: number } | null>(null);
  let copiedAnchor = $state<string | null>(null);
  let hideTimer: ReturnType<typeof setTimeout> | undefined;
  const clipboard = new UseClipboard({ delay: COPIED_MS });

  function positionFor(heading: HTMLElement) {
    const range = document.createRange();
    range.selectNodeContents(heading);
    const rects = range.getClientRects();
    const lastLine = rects[rects.length - 1] ?? heading.getBoundingClientRect();

    return { top: lastLine.top + lastLine.height / 2 - BUTTON_SIZE_PX / 2, left: lastLine.right + GAP_PX };
  }

  function show(heading: HTMLElement) {
    clearTimeout(hideTimer);
    if (hovered?.element === heading) return;
    if (!root) return;

    const target = readKbHeadingTargets(root).find((item) => item.element === heading);
    if (!target) return;

    hovered = { element: heading, anchor: target.anchor, ...positionFor(heading) };
  }

  function scheduleHide() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => (hovered = null), HIDE_DELAY_MS);
  }

  $effect(() => {
    const container = root;
    if (!container) return;

    const onPointerMove = (event: PointerEvent) => {
      const heading = event.target instanceof Element ? event.target.closest<HTMLElement>(HEADING_SELECTOR) : null;

      if (heading && container.contains(heading)) show(heading);
      else if (hovered) scheduleHide();
    };
    const onPointerLeave = () => scheduleHide();
    const onScroll = () => (hovered = null);

    container.addEventListener('pointermove', onPointerMove);
    container.addEventListener('pointerleave', onPointerLeave);
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });

    return () => {
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('scroll', onScroll, { capture: true });
      clearTimeout(hideTimer);
    };
  });

  function copyLink() {
    if (!hovered) return;

    copiedAnchor = hovered.anchor;
    void clipboard.copy(buildUrl(hovered.anchor));
  }

  function mountOnBody(node: HTMLElement) {
    const keepOpen = () => clearTimeout(hideTimer);
    document.body.append(node);
    node.addEventListener('pointerenter', keepOpen);
    node.addEventListener('pointerleave', scheduleHide);

    return () => {
      node.removeEventListener('pointerenter', keepOpen);
      node.removeEventListener('pointerleave', scheduleHide);
      node.remove();
    };
  }
</script>

{#if hovered}
  {@const status = copiedAnchor === hovered.anchor ? clipboard.status : undefined}
  <div
    {@attach mountOnBody}
    class="fixed z-50"
    style:top="{hovered.top}px"
    style:left="{hovered.left}px"
    data-testid="kb-heading-copy-link"
  >
    <IconButton
      variant="ghost"
      size="icon-xs"
      tooltip={status === 'success'
        ? $t('kb.heading_link.copied')
        : status === 'failure'
          ? $t('kb.heading_link.copy_failed')
          : $t('kb.heading_link.copy')}
      aria-label={$t('kb.heading_link.copy')}
      onclick={copyLink}
    >
      {#if status === 'success'}
        <CheckIcon size={14} />
      {:else if status === 'failure'}
        <XIcon size={14} />
      {:else}
        <LinkIcon size={14} />
      {/if}
    </IconButton>
  </div>
{/if}
