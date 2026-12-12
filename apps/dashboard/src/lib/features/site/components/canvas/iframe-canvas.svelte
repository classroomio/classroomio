<script lang="ts">
  import { untrack } from 'svelte';
  import { onDestroy } from 'svelte';
  import { SITE_INLINE_EDIT_TARGETS } from '@cio/ui/custom/site-builder/inline-edit';
  import { createCanvasBridge } from '../../editor/canvas-bridge';
  import { findNode } from '../../utils/document-commands';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import BlockToolbar from './block-toolbar.svelte';

  interface Props {
    previewBaseUrl: string;
    frameWidth: number;
    scale: number;
    viewportHeight: number;
  }

  let { previewBaseUrl, frameWidth, scale, viewportHeight }: Props = $props();

  const session = getSiteEditorContext();
  const store = $derived(session.store!);

  let iframe = $state<HTMLIFrameElement>();
  let isReady = $state(false);
  let selectionTop = $state<number | null>(null);

  const TOOLBAR_OFFSET = 44;

  const toolbarTop = $derived(selectionTop === null ? 8 : Math.max(8, selectionTop * scale - TOOLBAR_OFFSET));
  let bridge: ReturnType<typeof createCanvasBridge> | null = null;

  const src = $derived.by(() => {
    if (!session.page || !session.previewToken || session.previewTokenPageId !== session.page.id) return null;

    const base = `${previewBaseUrl.replace(/\/$/, '')}/_site-preview/${session.page.id}`;
    const courseQuery =
      session.isCourseTemplate && session.previewCourseSlug
        ? `&course=${encodeURIComponent(session.previewCourseSlug)}`
        : '';

    return `${base}?token=${encodeURIComponent(session.previewToken)}&embedded=1${courseQuery}`;
  });

  function attach(element: HTMLIFrameElement) {
    if (!src) return;

    bridge?.destroy();
    isReady = false;
    bridge = createCanvasBridge(element, new URL(src).origin, {
      onReady: () => (isReady = true),
      onNodeClick: (nodeId) => store.select(nodeId && store.isLocked(nodeId) ? null : nodeId),
      onNodeHover: (nodeId) => store.hover(nodeId),
      onSelectionRect: (nodeId, rect) => {
        selectionTop = rect && nodeId === store.selectedId ? rect.top : null;
      },
      onInlineCommit: commitInlineEdit
    });
  }

  function commitInlineEdit(nodeId: string, prop: string, value: string) {
    const location = findNode(store.document, nodeId);

    if (location?.kind !== 'block' || store.isLocked(nodeId)) return;

    if (SITE_INLINE_EDIT_TARGETS[location.node.type]?.prop !== prop) return;

    store.setProp(nodeId, prop, value);
  }

  $effect(() => {
    if (iframe) attach(iframe);
  });

  $effect(() => {
    if (!isReady || !session.chrome) return;

    const message = {
      type: 'draft:update' as const,
      document: store.document,
      chrome: session.chrome,
      theme: session.theme,
      data: session.previewApiData ?? undefined
    };

    untrack(() => bridge?.send(message));
  });

  $effect(() => {
    if (!isReady) return;

    const lockedIds = [...store.lockedIds];

    untrack(() => bridge?.send({ type: 'locks', ids: lockedIds }));
  });

  $effect(() => {
    if (!isReady) return;

    const nodeId = store.selectedId;

    untrack(() => bridge?.send({ type: 'select', id: nodeId }));
  });

  $effect(() => {
    if (!isReady) return;

    const nodeId = store.hoveredId;

    untrack(() => bridge?.send({ type: 'hover', id: nodeId }));
  });

  onDestroy(() => bridge?.destroy());
</script>

<div
  class="relative mx-auto my-6"
  style:width="{frameWidth * scale}px"
  style:height="{Math.max(viewportHeight - 48, 200)}px"
>
  {#if src}
    <iframe
      bind:this={iframe}
      {src}
      title="Site preview"
      class="bg-background absolute top-0 left-0 origin-top-left border-0 shadow-lg"
      style:width="{frameWidth}px"
      style:height="{Math.max(viewportHeight - 48, 200) / scale}px"
      style:transform="scale({scale})"
    ></iframe>
  {/if}

  {#if store.selectedLocation}
    <div class="absolute left-1/2 z-30 -translate-x-1/2" style:top="{toolbarTop}px">
      <BlockToolbar location={store.selectedLocation} ondragstart={() => undefined} ondragend={() => undefined} />
    </div>
  {/if}
</div>
