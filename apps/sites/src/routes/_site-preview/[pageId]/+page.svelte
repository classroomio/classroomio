<script lang="ts">
  import { onMount } from 'svelte';
  import { invalidateAll } from '$app/navigation';
  import { page } from '$app/state';
  import { setSiteEditContext, type SiteNodeKind } from '@cio/ui/custom/site-builder';
  import type { TSiteBlockData } from '@cio/utils/validation/site';

  import { mapSiteBlockData } from '$lib/site/map-data';
  import { createPreviewBridge } from '$lib/site/preview-bridge';
  import SiteView from '$lib/site/site-view.svelte';

  let { data } = $props();

  let document = $derived(data.view.page.document);
  let chrome = $derived(data.view.chrome);
  let theme = $derived(data.view.theme);
  let apiData = $derived<Record<string, TSiteBlockData>>(data.apiData);
  let revision = $state(0);
  let selectedId = $state<string | null>(null);
  let hoveredId = $state<string | null>(null);

  const renderData = $derived(mapSiteBlockData(document, apiData, page.url.searchParams, page.url.pathname));
  let bridge: ReturnType<typeof createPreviewBridge> | undefined;

  function findNode(id: string): HTMLElement | null {
    return globalThis.document.querySelector<HTMLElement>('[data-node-id="' + CSS.escape(id) + '"]');
  }

  function reportSelectionRect() {
    if (!selectedId) return;

    const rect = findNode(selectedId)?.getBoundingClientRect();

    bridge?.post({
      type: 'selection:rect',
      id: selectedId,
      rect: rect ? { top: rect.top, left: rect.left, width: rect.width, height: rect.height } : null
    });
  }

  setSiteEditContext({
    selectedId: () => selectedId,
    hoveredId: () => hoveredId,
    select: (id: string | null, kind: SiteNodeKind) => {
      selectedId = id;
      bridge?.post({ type: 'node:select', id, kind: id ? kind : null });
      queueMicrotask(reportSelectionRect);
    },
    hover: (id) => {
      hoveredId = id;
      bridge?.post({ type: 'node:hover', id });
    },
    labelFor: (kind, _id, type) => type ?? kind
  });

  $effect(() => {
    void document;
    void selectedId;
    requestAnimationFrame(reportSelectionRect);
  });

  onMount(() => {
    bridge = createPreviewBridge({
      allowedOrigins: data.previewOrigins,
      onMessage: (message) => {
        if (message.type === 'draft:update') {
          document = message.document;
          if (message.chrome) chrome = message.chrome;
          if (message.theme) theme = message.theme;
          if (message.data) apiData = message.data as Record<string, TSiteBlockData>;
          revision += 1;
        } else if (message.type === 'draft:reload') {
          void invalidateAll().then(() => (revision += 1));
        } else if (message.type === 'select') {
          selectedId = message.id;
        } else if (message.type === 'hover') {
          hoveredId = message.id;
        }
      }
    });

    window.addEventListener('resize', reportSelectionRect);
    window.addEventListener('scroll', reportSelectionRect, true);
    bridge.post({ type: 'ready', pageId: data.view.page.id });

    return () => {
      window.removeEventListener('resize', reportSelectionRect);
      window.removeEventListener('scroll', reportSelectionRect, true);
      bridge?.destroy();
    };
  });
</script>

<svelte:head>
  <title>{data.view.page.title}</title>
  <meta name="robots" content="noindex, nofollow" />
  <meta name="referrer" content="no-referrer" />
</svelte:head>

<SiteView
  org={data.view.org}
  {chrome}
  {theme}
  {document}
  {renderData}
  postsPath={data.view.postsPath}
  course={data.view.course}
  pageId={data.view.page.id}
  pathname={page.url.pathname}
  embedSrc={(blockId) =>
    '/_site-embed/' +
    encodeURIComponent(blockId) +
    '?pageId=' +
    data.view.page.id +
    '&token=' +
    encodeURIComponent(data.token) +
    '&v=' +
    revision}
  preview
/>
