<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '@cio/ui/tools';
  import { kbCitationsApi, kbLessonReading } from '../../api';
  import { currentOrg } from '$lib/utils/store/org';
  import {
    findKbCitationLinkClick,
    getKbRequiredReading,
    kbReadingLayoutForWidth
  } from '../../utils/kb-lesson-reading-utils';
  import { kbPageLinkOrigins } from '../../utils/kb-page-public-url';
  import LessonKbGoDeeperBar from './lesson-kb-go-deeper-bar.svelte';
  import LessonKbPageCard from './lesson-kb-page-card.svelte';
  import LessonKbRail from './lesson-kb-rail.svelte';
  import LessonKbReader from './lesson-kb-reader.svelte';

  interface Props {
    courseId: string;
    lessonId: string;
    enabled: boolean;
    canOpenInKb: boolean;
    children: Snippet;
  }

  let { courseId, lessonId, enabled, canOpenInKb, children }: Props = $props();

  const DEFAULT_CONTENT_CLASS = 'mx-auto w-full overflow-x-hidden md:max-w-[min(48rem,calc(100%-3rem))]';

  let width = $state(0);
  let contentEl = $state<HTMLElement | null>(null);
  let headingKeys = $state<string[]>([]);

  const citations = $derived(
    kbCitationsApi.lessonCitationsLessonId === lessonId
      ? (kbCitationsApi.lessonCitations?.citations ?? []).filter((citation) => citation.isVisibleToLearners)
      : []
  );
  const isActive = $derived(enabled && citations.length > 0);
  const layout = $derived(kbReadingLayoutForWidth(width));
  const requiredCount = $derived(getKbRequiredReading(citations).total);
  const unplacedCitations = $derived(
    citations.filter((citation) => !citation.anchorBlockId || !headingKeys.includes(citation.anchorBlockId))
  );

  $effect(() => {
    if (!enabled || !courseId || !lessonId || kbCitationsApi.lessonCitationsLessonId === lessonId) return;

    void kbCitationsApi.loadLessonCitations(courseId, lessonId);
  });

  $effect(() => {
    void lessonId;

    return () => kbLessonReading.close();
  });

  /** A lesson link to a page the lesson cites opens beside the lesson, at the section it points at. */
  function handleLessonLinkClick(event: MouseEvent) {
    const target = findKbCitationLinkClick(event, citations, kbPageLinkOrigins($currentOrg));
    if (!target) return;

    event.preventDefault();
    kbLessonReading.open(target.citationId, target.section);
  }

  $effect(() => {
    const root = contentEl;
    if (!root || !isActive) return;

    root.addEventListener('click', handleLessonLinkClick);

    return () => root.removeEventListener('click', handleLessonLinkClick);
  });
</script>

<div bind:clientWidth={width} class="w-full">
  {#if isActive}
    <LessonKbGoDeeperBar {citations} />
    <div
      class={cn('flex w-full justify-center', layout === 'wide' && 'gap-10 px-6', layout === 'margin' && 'gap-4 px-6')}
    >
      <div
        bind:this={contentEl}
        class={layout === 'inline' ? DEFAULT_CONTENT_CLASS : 'min-w-0 flex-1 overflow-x-hidden md:max-w-[44rem]'}
      >
        {#if layout === 'inline' && unplacedCitations.length > 0}
          <div class="mt-4 flex flex-col gap-2" data-testid="lesson-kb-inline-whole-lesson">
            {#each unplacedCitations as citation (citation.id)}
              <LessonKbPageCard {citation} variant="row" />
            {/each}
          </div>
        {/if}
        {@render children()}
      </div>
      <LessonKbRail {contentEl} {layout} {citations} {requiredCount} bind:headingKeys />
    </div>
    <LessonKbReader {courseId} {lessonId} {citations} {canOpenInKb} />
  {:else}
    <div class={DEFAULT_CONTENT_CLASS}>
      {@render children()}
    </div>
  {/if}
</div>
