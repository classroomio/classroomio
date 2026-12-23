<script lang="ts" generics="T extends { id: string }">
  import { onMount, tick, untrack, type Component, type Snippet } from 'svelte';
  import { flip } from 'svelte/animate';
  import type { TransitionConfig } from 'svelte/transition';
  import { dragHandleZone } from 'svelte-dnd-action';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import XIcon from '@lucide/svelte/icons/x';
  import { Empty } from '../empty';
  import * as AddBlock from '../add-block';
  import type { AddBlockChoice, AddBlockShortcut } from '../add-block';
  import { MachineBlankLesson } from '../animation/machines';
  import { cn } from '../../tools';

  interface Props {
    items: T[];
    editable?: boolean;
    spacingClass?: string;
    addChoices?: AddBlockChoice[];
    addMoreChoices?: AddBlockChoice[];
    addLabel?: string;
    addMoreLabel?: string;
    addSearchLabel?: string;
    addNoResultsLabel?: string;
    addComingSoonLabel?: string;
    addAiLabel?: string;
    addAiShortcut?: AddBlockShortcut | null;
    addNewLabel?: string;
    gapTestId?: string;
    emptyTitle?: string;
    emptyDescription?: string;
    emptyIcon?: Component;
    emptyMachineHeading?: string;
    emptyAction?: Snippet;
    renderItem: Snippet<[{ item: T; index: number; total: number; highlighted: boolean }]>;
    onAdd?: (type: string, index: number) => void;
    onAddAi?: () => void;
    onReorder?: (items: T[]) => void;
    scrollRailLabel: string;
    goToBlockLabel: (index: number) => string;
    itemTitle?: (item: T, index: number) => string;
    itemDescription?: (item: T, index: number) => string;
    dragHintLabel?: string;
    dismissHintLabel?: string;
    previewLabel?: string;
    storageKey?: string;
    highlightId?: string;
    showRail?: boolean;
  }

  let {
    items,
    editable = false,
    spacingClass = 'ui:gap-6',
    addChoices = [],
    addMoreChoices = [],
    addLabel = 'Add content',
    addMoreLabel,
    addSearchLabel,
    addNoResultsLabel,
    addComingSoonLabel,
    addAiLabel,
    addNewLabel,
    addAiShortcut = null,
    gapTestId,
    emptyTitle = 'No content',
    emptyDescription,
    emptyIcon,
    emptyMachineHeading,
    emptyAction,
    renderItem,
    onAdd,
    onAddAi,
    onReorder,
    scrollRailLabel,
    goToBlockLabel,
    itemTitle,
    itemDescription,
    dragHintLabel = 'Drag blocks to reorder them',
    dismissHintLabel = 'Dismiss',
    previewLabel,
    storageKey,
    highlightId,
    showRail: railEnabled = true
  }: Props = $props();

  const DOTS_AUTO_ACTIVE_SUPPRESSION_MS = 900;
  const TICK_BASE_PX = 10;
  const TICK_ACTIVE_PX = 16;
  const TICK_MAGNIFIED_PX = [28, 20, 14];
  const TICK_ROW_PX = 10;
  const RAIL_PADDING_Y_PX = 4;
  const HIGHLIGHT_MS = 1600;
  const DRAG_END_GRACE_MS = 250;
  const flipDurationMs = 180;
  const TOOLTIP_TEXT_FADE_MS = 120;
  const TOOLTIP_TEXT_START_OPACITY = 0.4;

  let orderedItems = $state<T[]>([]);
  let sourceItems: T[] | null = null;
  let dragging = $state(false);
  let activeItemId = $state('');
  let highlightedId = $state('');
  let rootElement = $state<HTMLDivElement | undefined>();
  let dragHintDismissed = $state(true);
  let activeMenuGapIndex = $state<number | null>(null);
  let railTooltipDismissed = $state(false);
  let hoveredItemId = $state<string | null>(null);
  let focusedItemId = $state<string | null>(null);
  let tooltipItemId = $state('');
  let slideTooltip = $state(false);
  let suppressAutoActiveUntil = 0;
  let scrollFrame: number | undefined;

  const showRail = $derived(railEnabled && orderedItems.length > 0);
  const hasTooltipTrigger = $derived(
    orderedItems.some((item) => item.id === hoveredItemId || item.id === focusedItemId)
  );
  const tooltipIndex = $derived(orderedItems.findIndex((item) => item.id === tooltipItemId));
  const targetTickIndex = $derived(hasTooltipTrigger && tooltipIndex !== -1 ? tooltipIndex : null);
  const tooltipVisible = $derived(targetTickIndex !== null && !railTooltipDismissed);
  const tooltipTopPx = $derived(RAIL_PADDING_Y_PX + Math.max(0, tooltipIndex) * TICK_ROW_PX + TICK_ROW_PX / 2);
  const tooltipItem = $derived(tooltipIndex === -1 ? undefined : orderedItems[tooltipIndex]);
  const tooltipTitle = $derived(
    tooltipItem ? (itemTitle?.(tooltipItem, tooltipIndex) ?? goToBlockLabel(tooltipIndex + 1)) : ''
  );
  const tooltipDescription = $derived(tooltipItem ? itemDescription?.(tooltipItem, tooltipIndex) : undefined);
  const showDragHint = $derived(editable && !dragHintDismissed && orderedItems.length > 1);

  onMount(() => {
    const recoverInterruptedDrag = () => {
      window.setTimeout(() => {
        if (!dragging) return;

        dragging = false;
        orderedItems = items;
        activeMenuGapIndex = null;
      }, DRAG_END_GRACE_MS);
    };

    window.addEventListener('pointerup', recoverInterruptedDrag);
    window.addEventListener('pointercancel', recoverInterruptedDrag);
    window.addEventListener('blur', recoverInterruptedDrag);

    if (storageKey) {
      try {
        dragHintDismissed = localStorage.getItem(storageKey) === '1';
      } catch {
        dragHintDismissed = true;
      }
    } else {
      dragHintDismissed = false;
    }

    return () => {
      window.removeEventListener('pointerup', recoverInterruptedDrag);
      window.removeEventListener('pointercancel', recoverInterruptedDrag);
      window.removeEventListener('blur', recoverInterruptedDrag);
    };
  });

  $effect(() => {
    const nextItems = items;
    if (dragging || nextItems === sourceItems) return;

    sourceItems = nextItems;
    orderedItems = nextItems;

    if (nextItems.length > 0 && !untrack(() => activeItemId)) {
      activeItemId = nextItems[0].id;
    }
  });

  $effect(() => {
    const nextHighlightId = highlightId;
    if (!nextHighlightId) return;

    highlightedId = nextHighlightId;
    void tick().then(() => {
      const element = rootElement?.querySelector<HTMLElement>(`[data-block-id="${nextHighlightId}"]`);
      element?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    const timeoutId = setTimeout(() => {
      if (highlightedId === nextHighlightId) highlightedId = '';
    }, HIGHLIGHT_MS);

    return () => clearTimeout(timeoutId);
  });

  function getReadingTop() {
    const pageRoot = rootElement?.closest('[data-slot="page"]');
    const header = pageRoot?.querySelector<HTMLElement>('[data-slot="page-header"]');
    if (!header) return 0;

    return Math.max(0, header.getBoundingClientRect().bottom);
  }

  function updateActiveItem(force = false) {
    if (!force && Date.now() < suppressAutoActiveUntil) return;

    const root = rootElement;
    if (!root) return;

    const elements = Array.from(root.querySelectorAll<HTMLElement>('[data-block-item]'));
    if (elements.length === 0) return;

    const atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    if (atBottom) {
      const lastItemId = elements[elements.length - 1]?.getAttribute('data-block-id');
      if (lastItemId) activeItemId = lastItemId;

      return;
    }

    const focusLine = Math.min(getReadingTop() + 24, window.innerHeight - 1);
    let nextActiveItemId = elements[0]?.getAttribute('data-block-id') ?? '';

    for (const element of elements) {
      if (element.getBoundingClientRect().top > focusLine) break;

      nextActiveItemId = element.getAttribute('data-block-id') ?? nextActiveItemId;
    }

    if (nextActiveItemId) activeItemId = nextActiveItemId;
  }

  function scheduleActiveItemUpdate(force = false) {
    if (scrollFrame !== undefined) return;

    scrollFrame = requestAnimationFrame(() => {
      scrollFrame = undefined;
      updateActiveItem(force);
    });
  }

  $effect(() => {
    const root = rootElement;
    if (!root) return;

    const handleScroll = () => scheduleActiveItemUpdate();
    const handleResize = () => scheduleActiveItemUpdate(true);
    const handleUserScrollIntent = () => {
      suppressAutoActiveUntil = 0;
      scheduleActiveItemUpdate();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleResize);
    window.addEventListener('wheel', handleUserScrollIntent, { passive: true });
    window.addEventListener('touchstart', handleUserScrollIntent, { passive: true });

    const resizeObserver = new ResizeObserver(handleResize);
    resizeObserver.observe(root);

    scheduleActiveItemUpdate(true);

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('wheel', handleUserScrollIntent);
      window.removeEventListener('touchstart', handleUserScrollIntent);
      resizeObserver.disconnect();

      if (scrollFrame !== undefined) {
        cancelAnimationFrame(scrollFrame);
        scrollFrame = undefined;
      }
    };
  });

  $effect(() => {
    const renderKey = `${editable}:${orderedItems.map((item) => item.id).join(':')}`;
    if (!rootElement || !renderKey) return;

    void tick().then(() => scheduleActiveItemUpdate(true));
  });

  function dismissDragHint() {
    dragHintDismissed = true;
    if (!storageKey) return;

    try {
      localStorage.setItem(storageKey, '1');
    } catch {
      return;
    }
  }

  function handleConsider(event: CustomEvent<{ items: T[] }>) {
    dragging = true;
    orderedItems = event.detail.items;
  }

  function handleFinalize(event: CustomEvent<{ items: T[] }>) {
    dragging = false;
    orderedItems = onReorder ? event.detail.items : items;
    onReorder?.(event.detail.items);
  }

  function selectGapType(type: string, index: number) {
    activeMenuGapIndex = null;
    onAdd?.(type, index);
  }

  function getTickWidthPx(index: number, active: boolean) {
    const baseWidth = active ? TICK_ACTIVE_PX : TICK_BASE_PX;
    if (targetTickIndex === null) return baseWidth;

    const magnifiedWidth = TICK_MAGNIFIED_PX[Math.abs(index - targetTickIndex)] ?? 0;

    return Math.max(baseWidth, magnifiedWidth);
  }

  function tooltipTextIn(): TransitionConfig {
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    return {
      duration: prefersReducedMotion ? 0 : TOOLTIP_TEXT_FADE_MS,
      css: (progress) => `opacity: ${TOOLTIP_TEXT_START_OPACITY + (1 - TOOLTIP_TEXT_START_OPACITY) * progress}`
    };
  }

  function moveTooltipTo(itemId: string) {
    slideTooltip = tooltipVisible;
    tooltipItemId = itemId;
  }

  function handleTickPointerEnter(itemId: string) {
    moveTooltipTo(itemId);
    railTooltipDismissed = false;
    hoveredItemId = itemId;
  }

  function releaseKeyboardTrigger() {
    focusedItemId = null;
    if (hoveredItemId) moveTooltipTo(hoveredItemId);
  }

  function handleTickPointerDown(itemId: string) {
    hoveredItemId = itemId;
    releaseKeyboardTrigger();
  }

  function handleTickFocus(itemId: string, event: FocusEvent & { currentTarget: HTMLElement }) {
    if (!event.currentTarget.matches(':focus-visible')) {
      releaseKeyboardTrigger();
      return;
    }

    moveTooltipTo(itemId);
    railTooltipDismissed = false;
    focusedItemId = itemId;
  }

  function handleTickBlur(itemId: string, event: FocusEvent & { currentTarget: HTMLElement }) {
    const nextFocus = event.relatedTarget;
    const focusStaysOnRail =
      nextFocus instanceof Node && Boolean(event.currentTarget.parentElement?.contains(nextFocus));
    if (focusStaysOnRail || focusedItemId !== itemId) return;

    releaseKeyboardTrigger();
  }

  function handleRailPointerLeave() {
    hoveredItemId = null;
    if (focusedItemId) moveTooltipTo(focusedItemId);
  }

  function scrollToItem(itemId: string) {
    activeItemId = itemId;
    suppressAutoActiveUntil = Date.now() + DOTS_AUTO_ACTIVE_SUPPRESSION_MS;

    const element = rootElement?.querySelector<HTMLElement>(`[data-block-id="${itemId}"]`);
    if (!element) return;

    const targetTop = element.getBoundingClientRect().top + window.scrollY - getReadingTop() - 16;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    window.scrollTo({
      top: Math.max(0, targetTop),
      behavior: prefersReducedMotion ? 'auto' : 'smooth'
    });
  }
</script>

{#snippet emptyMachine()}
  <div class="ui:mx-auto ui:h-52 ui:w-full ui:max-w-[340px]" style:--machine-face="var(--background)">
    <MachineBlankLesson heading={emptyMachineHeading} />
  </div>
{/snippet}

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape') return;

    activeMenuGapIndex = null;
    railTooltipDismissed = true;
  }}
  onclick={() => {
    if (activeMenuGapIndex !== null) activeMenuGapIndex = null;
  }}
/>

<div bind:this={rootElement} class="ui:relative ui:mx-auto ui:w-full ui:max-w-4xl ui:overflow-visible">
  {#if showDragHint}
    <div
      class="ui:bg-muted/40 ui:text-muted-foreground ui:mx-2 ui:mb-4 ui:flex ui:items-center ui:gap-2 ui:rounded-lg ui:border ui:px-4 ui:py-2 ui:text-sm ui:sm:mx-4"
    >
      <GripVerticalIcon size={14} />
      <span class="ui:flex-1">{dragHintLabel}</span>
      <button
        type="button"
        class="ui:hover:text-foreground ui:rounded ui:p-1 ui:transition"
        aria-label={dismissHintLabel}
        onclick={dismissDragHint}
      >
        <XIcon size={14} />
      </button>
    </div>
  {/if}

  {#if orderedItems.length === 0}
    <Empty
      title={emptyTitle}
      description={emptyDescription}
      icon={emptyIcon}
      media={emptyIcon ? undefined : emptyMachine}
      variant="page"
      class="ui:bg-card/60 ui:mx-[5px] ui:w-auto ui:max-w-[640px]! ui:border-solid ui:text-center"
      contentClass="ui:max-w-none!"
    >
      {#if emptyAction}
        {@render emptyAction()}
      {/if}
    </Empty>
  {:else}
    <div class="ui:relative ui:flex ui:items-start ui:gap-2">
      {#if showRail}
        <aside
          onpointerleave={handleRailPointerLeave}
          style:padding-block="{RAIL_PADDING_Y_PX}px"
          class="ui:fixed ui:top-1/2 ui:z-20 ui:hidden ui:shrink-0 ui:-translate-y-1/2 ui:flex-col ui:items-start ui:lg:-ml-10 ui:lg:flex"
          aria-label={scrollRailLabel}
        >
          {#each orderedItems as item, index (item.id)}
            {@const active = activeItemId === item.id}
            {@const title = itemTitle?.(item, index) ?? goToBlockLabel(index + 1)}
            {@const description = itemDescription?.(item, index)}
            <button
              type="button"
              onclick={() => scrollToItem(item.id)}
              aria-label={description
                ? `${goToBlockLabel(index + 1)}: ${title} — ${description}`
                : `${goToBlockLabel(index + 1)}: ${title}`}
              onpointerenter={() => handleTickPointerEnter(item.id)}
              onpointerdown={() => handleTickPointerDown(item.id)}
              onfocus={(event) => handleTickFocus(item.id, event)}
              onblur={(event) => handleTickBlur(item.id, event)}
              aria-current={active ? 'true' : undefined}
              style:height="{TICK_ROW_PX}px"
              class="ui:group/tick ui:relative ui:flex ui:w-8 ui:cursor-pointer ui:items-center ui:pl-1"
            >
              <span
                style:width="{getTickWidthPx(index, active)}px"
                style:height="{active || targetTickIndex === index ? 2 : 1}px"
                class="ui:block ui:rounded-full ui:transition-all {active
                  ? 'ui:bg-primary'
                  : 'ui:bg-muted-foreground/40 ui:group-hover/tick:bg-muted-foreground ui:group-focus-visible/tick:bg-muted-foreground'}"
              ></span>
            </button>
          {/each}

          <div
            aria-hidden="true"
            style:transform="translateY(calc({tooltipTopPx}px - 50%))"
            class={cn(
              'ui:absolute ui:top-0 ui:left-full ui:pl-2 ui:duration-200 ui:ease-out ui:motion-reduce:transition-none',
              slideTooltip ? 'ui:transition-[opacity,transform]' : 'ui:transition-opacity',
              tooltipVisible ? 'ui:opacity-100' : 'ui:pointer-events-none ui:opacity-0'
            )}
          >
            <div
              class="ui:bg-popover ui:text-popover-foreground ui:w-64 ui:rounded-lg ui:border ui:px-3 ui:py-2 ui:text-left ui:shadow-md"
            >
              {#key tooltipItemId}
                <div in:tooltipTextIn>
                  <span class="ui:block ui:truncate ui:text-sm ui:font-medium">{tooltipTitle}</span>
                  {#if tooltipDescription}
                    <span class="ui:text-muted-foreground ui:mt-0.5 ui:line-clamp-3 ui:block ui:text-sm">
                      {tooltipDescription}
                    </span>
                  {/if}
                </div>
              {/key}
            </div>
          </div>
        </aside>
      {/if}

      <div class="ui:min-w-0 ui:flex-1">
        {#if editable}
          <section
            use:dragHandleZone={{
              items: orderedItems,
              flipDurationMs,
              dropFromOthersDisabled: true,
              dropTargetStyle: {
                border: '2px var(--ring) solid',
                'border-style': 'dashed',
                'border-radius': '0.75rem'
              }
            }}
            class="ui:flex ui:flex-col ui:px-2 ui:pt-1 ui:sm:px-4"
            onconsider={handleConsider}
            onfinalize={handleFinalize}
          >
            {#each orderedItems as item, index (item.id)}
              <div class="ui:relative ui:min-w-0" animate:flip={{ duration: flipDurationMs }}>
                <div
                  class={cn('ui:transition-opacity ui:duration-150', activeMenuGapIndex !== null && 'ui:opacity-40')}
                >
                  {@render renderItem({
                    item,
                    index,
                    total: orderedItems.length,
                    highlighted: highlightedId === item.id
                  })}
                </div>

                {#if addChoices.length > 0 && index < orderedItems.length - 1}
                  <AddBlock.Menu
                    open={activeMenuGapIndex === index + 1}
                    choices={addChoices}
                    moreChoices={addMoreChoices}
                    {addLabel}
                    moreLabel={addMoreLabel}
                    searchLabel={addSearchLabel}
                    noResultsLabel={addNoResultsLabel}
                    comingSoonLabel={addComingSoonLabel}
                    aiLabel={addAiLabel}
                    aiShortcut={addAiShortcut}
                    newLabel={addNewLabel}
                    onAi={onAddAi}
                    testId={gapTestId}
                    onToggle={() => {
                      activeMenuGapIndex = activeMenuGapIndex === index + 1 ? null : index + 1;
                    }}
                    onClose={() => {
                      activeMenuGapIndex = null;
                    }}
                    onSelect={(type) => selectGapType(type, index + 1)}
                  />
                {/if}
              </div>
            {/each}
          </section>
        {:else}
          {#if previewLabel}
            <div class="ui:mb-4 ui:flex ui:items-center ui:justify-center">
              <span class="ui:text-muted-foreground ui:rounded-full ui:px-3 ui:py-1 ui:text-xs ui:font-medium">
                {previewLabel}
              </span>
            </div>
          {/if}
          <div class="ui:flex ui:flex-col {spacingClass}">
            {#each orderedItems as item, index (item.id)}
              <div class="ui:relative" animate:flip={{ duration: flipDurationMs }}>
                {@render renderItem({
                  item,
                  index,
                  total: orderedItems.length,
                  highlighted: highlightedId === item.id
                })}
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  {/if}
</div>
