<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import { mount, unmount } from 'svelte';
  import { t } from '$lib/utils/functions/translations';
  import {
    KB_HEADING_SELECTOR,
    KB_READING_MOUNT_ATTRIBUTE,
    orderKbCitationsByHeadings,
    readKbHeadingElements,
    type KbReadingLayout
  } from '../../utils/kb-lesson-reading-utils';
  import type { LessonKbCitation } from '../../utils/types';
  import LessonKbHeadingChip from './lesson-kb-heading-chip.svelte';
  import LessonKbMarginIcon from './lesson-kb-margin-icon.svelte';
  import LessonKbPageCard from './lesson-kb-page-card.svelte';

  interface Props {
    contentEl: HTMLElement | null;
    layout: KbReadingLayout;
    citations: LessonKbCitation[];
    requiredCount: number;
    headingKeys?: string[];
  }

  let { contentEl, layout, citations, requiredCount, headingKeys = $bindable([]) }: Props = $props();

  const CARD_GAP_PX = 10;

  type Mounted = { element: HTMLElement; instance: ReturnType<typeof mount> };

  let railEl = $state<HTMLElement | null>(null);
  let positions = $state<Record<string, number>>({});
  let railHeight = $state(0);
  const mounts: Record<string, Mounted> = {};

  const orderedCitations = $derived(orderKbCitationsByHeadings(citations, headingKeys));

  function nextHeadingAfter(heading: HTMLElement) {
    let sibling = heading.nextElementSibling;
    while (sibling && !(sibling.matches(KB_HEADING_SELECTOR) && !sibling.hasAttribute(KB_READING_MOUNT_ATTRIBUTE))) {
      sibling = sibling.nextElementSibling;
    }

    return sibling;
  }

  function placeMount(
    mountKey: string,
    place: (element: HTMLElement) => void,
    render: (target: HTMLElement) => Mounted['instance']
  ) {
    const existing = mounts[mountKey];
    if (existing?.element.isConnected) return;

    if (existing) void unmount(existing.instance);
    const element = document.createElement(mountKey.startsWith('chip:') ? 'span' : 'div');
    element.setAttribute(KB_READING_MOUNT_ATTRIBUTE, '');
    element.setAttribute('contenteditable', 'false');
    place(element);
    mounts[mountKey] = { element, instance: render(element) };
  }

  function syncMounts(headings: Map<string, HTMLElement>) {
    const wanted: string[] = [];

    for (const citation of citations) {
      const heading = citation.anchorBlockId ? headings.get(citation.anchorBlockId) : undefined;
      if (!heading) continue;

      if (layout === 'inline') {
        const mountKey = `row:${citation.id}:${citation.read?.progress ?? 0}:${citation.read?.completedAt ?? ''}:${citation.note ?? ''}`;
        wanted.push(mountKey);
        placeMount(
          mountKey,
          (element) => {
            element.className = 'not-prose my-2';
            const next = nextHeadingAfter(heading);
            if (next) next.before(element);
            else heading.parentElement?.append(element);
          },
          (target) => mount(LessonKbPageCard, { target, props: { citation, variant: 'row' } })
        );
      } else {
        const mountKey = `chip:${citation.id}`;
        wanted.push(mountKey);
        placeMount(
          mountKey,
          (element) => heading.append(element),
          (target) => mount(LessonKbHeadingChip, { target, props: { citationId: citation.id } })
        );
      }
    }

    for (const [mountKey, mounted] of Object.entries(mounts)) {
      if (wanted.includes(mountKey)) continue;

      void unmount(mounted.instance);
      mounted.element.remove();
      delete mounts[mountKey];
    }
  }

  function clearMounts() {
    for (const [mountKey, mounted] of Object.entries(mounts)) {
      void unmount(mounted.instance);
      mounted.element.remove();
      delete mounts[mountKey];
    }
  }

  function layoutCards(headings: Map<string, HTMLElement>) {
    if (!railEl) return;

    const railTop = railEl.getBoundingClientRect().top;
    const header = railEl.querySelector<HTMLElement>('[data-rail-header]');
    let previousBottom = header ? header.offsetTop + header.offsetHeight : 0;
    const next: Record<string, number> = {};

    for (const citation of orderedCitations) {
      const card = railEl.querySelector<HTMLElement>(`[data-rail-item="${citation.id}"]`);
      if (!card) continue;

      const heading = citation.anchorBlockId ? headings.get(citation.anchorBlockId) : undefined;
      const wanted = heading ? heading.getBoundingClientRect().top - railTop : 0;
      const top = Math.max(wanted, previousBottom + CARD_GAP_PX);
      next[citation.id] = top;
      previousBottom = top + card.offsetHeight;
    }

    positions = next;
    railHeight = previousBottom;
  }

  let frame = 0;
  let observer: MutationObserver | null = null;

  function sync() {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      observer?.disconnect();
      const headings = readKbHeadingElements(contentEl);
      headingKeys = [...headings.keys()];
      syncMounts(headings);
      layoutCards(headings);
      if (contentEl) observer?.observe(contentEl, { childList: true, subtree: true, characterData: true });
    });
  }

  $effect(() => {
    if (!contentEl) return;

    void citations;
    void layout;
    observer = new MutationObserver(sync);
    const resizeObserver = new ResizeObserver(sync);
    resizeObserver.observe(contentEl);
    sync();

    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      observer = null;
      resizeObserver.disconnect();
      clearMounts();
    };
  });
</script>

{#if layout === 'wide'}
  <aside
    bind:this={railEl}
    class="relative w-[300px] shrink-0 pt-5"
    style:min-height="{railHeight}px"
    aria-label={$t('kb.reading.go_deeper')}
    data-testid="lesson-kb-rail"
  >
    <div
      data-rail-header
      class="ui:text-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase"
    >
      <BookOpenIcon size={13} />
      {$t('kb.reading.go_deeper')}
      <span class="ml-auto font-normal tracking-normal normal-case">
        {$t('kb.reading.page_count', { count: citations.length })}{#if requiredCount > 0}
          · {$t('kb.reading.required_count', { count: requiredCount })}{/if}
      </span>
    </div>
    {#each orderedCitations as citation, index (citation.id)}
      <div
        data-rail-item={citation.id}
        class="absolute inset-x-0 transition-[top] duration-150"
        style:top="{positions[citation.id] ?? 0}px"
      >
        <LessonKbPageCard {citation} variant={citation.isRequired || index === 0 ? 'card' : 'compact'} />
      </div>
    {/each}
  </aside>
{:else if layout === 'margin'}
  <aside
    bind:this={railEl}
    class="relative w-[34px] shrink-0 pt-5"
    style:min-height="{railHeight}px"
    aria-label={$t('kb.reading.go_deeper')}
    data-testid="lesson-kb-margin"
  >
    <div data-rail-header></div>
    {#each orderedCitations as citation (citation.id)}
      <div data-rail-item={citation.id} class="absolute right-0" style:top="{positions[citation.id] ?? 0}px">
        <LessonKbMarginIcon {citation} />
      </div>
    {/each}
  </aside>
{/if}
