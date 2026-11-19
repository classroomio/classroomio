<script lang="ts">
  import { onMount, tick, untrack, type Component } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import {
    SITE_BLOCK_COMPONENTS,
    SitePage,
    resolveSiteIcon,
    setSiteEditContext,
    uptrailCourseTemplate,
    type SiteNodeKind
  } from '@cio/ui/custom/site-builder';
  import { isSiteBlockType, type TSiteBlockType } from '@cio/utils/validation/site';
  import { snackbar } from '$features/ui/snackbar/store';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { SITE_DOCUMENT_MIME } from '../../utils/constants';
  import { findNode } from '../../utils/document-commands';
  import { computeDropTarget, toMoveTarget, type DropIndicator, type DropNodeRect } from '../../utils/drop-target';
  import { inlineTextToHtml } from '../../utils/inline-edit';
  import type { SiteInlineEdit } from '../../utils/types';
  import { toSiteBlockTranslationKey } from '../../utils/labels';
  import BlockToolbar from './block-toolbar.svelte';
  import InlineEditor from './inline-editor.svelte';

  interface Props {
    frameWidth: number;
    scale: number;
  }

  let { frameWidth, scale }: Props = $props();

  type Rect = { top: number; left: number; width: number; height: number };

  const INLINE_TARGETS: Record<string, { prop: string; mode: 'inline' | 'rich'; selector: string }> = {
    heading: { prop: 'title', mode: 'inline', selector: 'h1, h2, h3' },
    'rich-text': { prop: 'html', mode: 'rich', selector: 'p, ul, ol' }
  };

  const session = getSiteEditorContext();
  const store = $derived(session.store!);

  let wrapper = $state<HTMLElement>();
  let frame = $state<HTMLElement>();
  let frameHeight = $state(0);
  let selectedRect = $state<Rect | null>(null);
  let sectionRects = $state<Rect[]>([]);
  let dropIndicator = $state<DropIndicator | null>(null);
  let inlineEdit = $state<SiteInlineEdit | null>(null);
  let inlineTarget: HTMLElement | null = null;
  let draggingNode: { id: string; kind: 'block' | 'section' } | null = null;

  const selectedLocation = $derived(store.selectedLocation);
  const isEmpty = $derived(store.document.sections.length === 0);
  const templateCourse = $derived(
    session.page?.kind === 'COURSE_TEMPLATE' ? (session.previewCourse ?? uptrailCourseTemplate) : undefined
  );
  const insertionPoints = $derived(
    sectionRects.map((rect, index) => {
      const previous = sectionRects[index - 1];

      return { index, top: previous ? (previous.top + previous.height + rect.top) / 2 : rect.top };
    })
  );
  const endInsertion = $derived.by(() => {
    const last = sectionRects[sectionRects.length - 1];

    return last ? { index: sectionRects.length, top: last.top + last.height } : null;
  });
  const toolbarStyle = $derived.by(() => {
    if (!selectedRect || selectedRect.height === 0) return null;

    const top = selectedRect.top < 44 ? selectedRect.top + 6 : selectedRect.top - 40;

    return { top, left: Math.max(selectedRect.left, 4) };
  });

  setSiteEditContext({
    selectedId: () => store.selectedId,
    select: (id: string | null, kind: SiteNodeKind) => {
      if (id && store.isLocked(id)) return;

      store.select(id);

      if (kind === 'chrome') session.railPanel = 'navigation';
    },
    hoveredId: () => store.hoveredId,
    hover: (id) => store.hover(id),
    labelFor: (kind, _id, type) => {
      if (kind === 'block' && type) return t.get(toSiteBlockTranslationKey(`site.block.${type}.name`));

      if (kind === 'chrome') return t.get(`site.canvas.chrome.${type}`);

      return t.get(`site.canvas.${kind}`);
    },
    iconFor: (kind, type) => {
      if (kind !== 'block' || !type || !isSiteBlockType(type)) return undefined;

      return resolveSiteIcon(SITE_BLOCK_COMPONENTS[type].icon) as unknown as Component;
    }
  });

  function toRect(element: Element): Rect {
    const wrapperRect = wrapper!.getBoundingClientRect();
    const rect = element.getBoundingClientRect();

    return {
      top: rect.top - wrapperRect.top,
      left: rect.left - wrapperRect.left,
      width: rect.width,
      height: rect.height
    };
  }

  function findElement(id: string): Element | null {
    return frame?.querySelector(`[data-node-id="${CSS.escape(id)}"]`) ?? null;
  }

  function measure() {
    if (!wrapper || !frame) return;

    const selected = store.selectedId ? findElement(store.selectedId) : null;

    selectedRect = selected ? toRect(selected) : null;
    sectionRects = store.document.sections
      .map((section) => findElement(section.id))
      .filter((element): element is Element => element !== null)
      .map(toRect);
  }

  $effect(() => {
    void [
      store.document,
      store.selectedId,
      store.breakpoint,
      session.theme,
      session.chrome,
      session.previewData,
      scale,
      frameWidth
    ];

    untrack(() => void tick().then(() => requestAnimationFrame(measure)));
  });

  onMount(() => {
    if (!frame) return;

    const observer = new ResizeObserver(measure);

    observer.observe(frame);

    return () => observer.disconnect();
  });

  function collectDropRects(): DropNodeRect[] {
    if (!frame) return [];

    return Array.from(frame.querySelectorAll<HTMLElement>('[data-node-id]'))
      .filter((element) => ['section', 'column', 'block'].includes(element.dataset.nodeKind ?? ''))
      .map((element) => {
        const rect = toRect(element);

        return {
          id: element.dataset.nodeId!,
          kind: element.dataset.nodeKind as DropNodeRect['kind'],
          top: rect.top,
          bottom: rect.top + rect.height,
          left: rect.left,
          right: rect.left + rect.width
        };
      });
  }

  function getDragKind(types: readonly string[]): 'block' | 'section' | null {
    if (types.includes(SITE_DOCUMENT_MIME.block)) return 'block';

    if (types.includes(SITE_DOCUMENT_MIME.layout)) return 'section';

    if (types.includes(SITE_DOCUMENT_MIME.node)) return draggingNode?.kind ?? null;

    return null;
  }

  function resolveDrop(event: DragEvent, kind: 'block' | 'section') {
    const wrapperRect = wrapper!.getBoundingClientRect();

    return computeDropTarget(
      store.document,
      collectDropRects(),
      { x: event.clientX - wrapperRect.left, y: event.clientY - wrapperRect.top },
      kind
    );
  }

  function handleDragOver(event: DragEvent) {
    const kind = getDragKind(event.dataTransfer?.types ?? []);

    if (!kind || !event.dataTransfer) return;

    event.preventDefault();
    event.dataTransfer.dropEffect = draggingNode ? 'move' : 'copy';
    dropIndicator = resolveDrop(event, kind)?.indicator ?? null;
  }

  function handleDragLeave(event: DragEvent) {
    if (event.relatedTarget instanceof Node && wrapper?.contains(event.relatedTarget)) return;

    dropIndicator = null;
  }

  function handleDrop(event: DragEvent) {
    const transfer = event.dataTransfer;
    const kind = getDragKind(transfer?.types ?? []);

    if (!transfer || !kind) return;

    event.preventDefault();
    dropIndicator = null;

    const result = resolveDrop(event, kind);
    const blockType = transfer.getData(SITE_DOCUMENT_MIME.block);
    const columnCount = Number(transfer.getData(SITE_DOCUMENT_MIME.layout));
    const nodeId = transfer.getData(SITE_DOCUMENT_MIME.node);
    const endTarget = { sectionIndex: store.document.sections.length };

    if (blockType && isSiteBlockType(blockType)) {
      const isLocked = SITE_BLOCK_COMPONENTS[blockType].plan === 'paid' && !session.isPaid;

      if (isLocked) {
        snackbar.error('site.canvas.paid_block');

        return;
      }

      store.insertBlockOfType(blockType as TSiteBlockType, result?.target ?? endTarget);

      return;
    }

    if (columnCount) {
      const index = result && 'sectionIndex' in result.target ? result.target.sectionIndex : endTarget.sectionIndex;

      store.insertSectionWithColumns(columnCount, index);

      return;
    }

    if (nodeId && result) store.move(nodeId, toMoveTarget(store.document, nodeId, result.target));
  }

  function startNodeDrag(nodeId: string) {
    const location = findNode(store.document, nodeId);

    draggingNode = { id: nodeId, kind: location?.kind === 'section' ? 'section' : 'block' };
  }

  function endNodeDrag() {
    draggingNode = null;
    dropIndicator = null;
  }

  function setInsertCursor(sectionIndex: number) {
    store.select(null);
    store.insertCursor = { sectionIndex };
    session.railPanel = 'add';
  }

  function startInlineEdit(event: MouseEvent) {
    const nodeElement = (event.target as Element).closest<HTMLElement>('[data-node-kind="block"]');
    const config = nodeElement?.dataset.nodeType ? INLINE_TARGETS[nodeElement.dataset.nodeType] : undefined;

    if (!nodeElement || !config || !wrapper) return;

    const target = nodeElement.querySelector<HTMLElement>(config.selector);
    const location = findNode(store.document, nodeElement.dataset.nodeId!);
    const element = config.mode === 'rich' ? (target?.parentElement ?? null) : target;

    if (!element || location?.kind !== 'block') return;

    event.preventDefault();

    const rect = toRect(element);
    const styles = getComputedStyle(element);
    const stored = (location.node.props as Record<string, unknown>)[config.prop];
    const text = typeof stored === 'string' ? stored : '';

    inlineTarget = element;
    element.style.visibility = 'hidden';
    inlineEdit = {
      id: location.node.id,
      prop: config.prop,
      mode: config.mode,
      html: config.mode === 'inline' ? inlineTextToHtml(text) : text,
      rect: { top: rect.top / scale, left: rect.left / scale, width: rect.width / scale, height: rect.height / scale },
      styles: {
        fontFamily: styles.fontFamily,
        fontSize: styles.fontSize,
        fontWeight: styles.fontWeight,
        lineHeight: styles.lineHeight,
        letterSpacing: styles.letterSpacing,
        textAlign: styles.textAlign,
        textTransform: styles.textTransform,
        color: styles.color
      }
    };
  }

  function finishInlineEdit(value: string | null) {
    const edit = inlineEdit;

    if (inlineTarget) inlineTarget.style.visibility = '';

    inlineTarget = null;
    inlineEdit = null;

    if (edit && value !== null) store.setProp(edit.id, edit.prop, value);
  }
</script>

<div
  bind:this={wrapper}
  class="relative mx-auto my-6"
  style:width="{frameWidth * scale}px"
  style:height="{Math.max(frameHeight * scale, 1)}px"
  role="presentation"
  ondragover={handleDragOver}
  ondragleave={handleDragLeave}
  ondrop={handleDrop}
>
  <div
    bind:this={frame}
    bind:offsetHeight={frameHeight}
    class="bg-background absolute top-0 left-0 origin-top-left shadow-lg"
    style:width="{frameWidth}px"
    style:transform="scale({scale})"
    role="presentation"
    ondblclick={startInlineEdit}
    data-testid="site-canvas-frame"
  >
    <SitePage
      document={store.document}
      chrome={session.chrome!}
      theme={session.theme}
      data={session.previewData}
      course={templateCourse}
      orgName={$currentOrg.name}
      logoUrl={$currentOrg.avatarUrl ?? undefined}
      disableLinks
    />
  </div>

  <div
    class="pointer-events-none absolute top-0 left-0 origin-top-left"
    style:width="{frameWidth}px"
    style:height="{frameHeight}px"
    style:transform="scale({scale})"
  >
    {#if inlineEdit}
      <div class="pointer-events-auto">
        <InlineEditor
          edit={inlineEdit}
          oncommit={(value) => finishInlineEdit(value)}
          oncancel={() => finishInlineEdit(null)}
        />
      </div>
    {/if}
  </div>

  <div class="pointer-events-none absolute inset-0">
    {#if dropIndicator}
      <div
        class="bg-primary absolute z-40 h-1 rounded-full"
        style:top="{dropIndicator.top - 2}px"
        style:left="{dropIndicator.left}px"
        style:width="{dropIndicator.width}px"
      ></div>
    {/if}

    {#each [...insertionPoints, ...(endInsertion ? [endInsertion] : [])] as point (point.index)}
      {@const isActive =
        store.insertCursor !== null &&
        'sectionIndex' in store.insertCursor &&
        store.insertCursor.sectionIndex === point.index}
      <div
        class="pointer-events-auto absolute inset-x-0 z-20 flex h-6 -translate-y-1/2 items-center justify-center opacity-0 transition-opacity focus-within:opacity-100 hover:opacity-100"
        class:opacity-100={isActive}
        style:top="{point.top}px"
      >
        <div class="bg-primary/40 absolute inset-x-0 h-px"></div>
        <Button
          variant="secondary"
          size="icon-xs"
          class="relative rounded-full"
          aria-label={$t('site.canvas.insert_here')}
          title={$t('site.canvas.insert_here')}
          onclick={() => setInsertCursor(point.index)}
        >
          <PlusIcon />
        </Button>
      </div>
    {/each}

    {#if isEmpty}
      <div
        class="ui:bg-background ui:border-border pointer-events-auto absolute inset-x-0 top-24 z-20 mx-auto flex max-w-sm flex-col items-center gap-3 rounded-lg border border-dashed p-8 text-center shadow-sm"
      >
        <p class="font-semibold">{$t('site.canvas.empty.title')}</p>
        <p class="ui:text-muted-foreground text-sm">{$t('site.canvas.empty.description')}</p>
        <Button size="sm" onclick={() => (session.railPanel = 'add')}>{$t('site.canvas.empty.cta')}</Button>
      </div>
    {/if}

    {#if toolbarStyle && selectedLocation && !inlineEdit}
      <div
        class="pointer-events-auto absolute z-30"
        style:top="{toolbarStyle.top}px"
        style:left="{toolbarStyle.left}px"
      >
        <BlockToolbar location={selectedLocation} ondragstart={startNodeDrag} ondragend={endNodeDrag} />
      </div>
    {/if}
  </div>
</div>
