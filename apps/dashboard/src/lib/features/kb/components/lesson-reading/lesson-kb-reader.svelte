<script lang="ts">
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import FlagIcon from '@lucide/svelte/icons/flag';
  import HistoryIcon from '@lucide/svelte/icons/history';
  import XIcon from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import * as Sheet from '@cio/ui/base/sheet';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';
  import BlockReader from '$features/block/components/block-reader.svelte';
  import { lessonApi } from '$features/course/api';
  import type { BlockVideoPlayerProps, BlockViewHost, BlockViewModel } from '$features/block/utils/types';
  import PublicBlockVideoPlayer from '$features/course/components/public/public-block-video-player.svelte';
  import {
    DEFAULT_READING_DENSITY,
    getReadingDensitySpacingClass
  } from '$features/course/utils/lesson-reading-density';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { kbCitationsApi, kbLessonReading } from '../../api';
  import { kbPageCoverUrl, pickDefaultKbPageCover } from '../../utils/kb-page-covers';
  import { buildPublicKbPageUrl, kbPageLinkOrigins } from '../../utils/kb-page-public-url';
  import { displayKbPageTitle } from '../../utils/kb-page-list-utils';
  import { kbVerificationState } from '../../utils/kb-space-utils';
  import {
    findKbCitationLinkClick,
    isKbCitationRead,
    nextUnreadKbCitation,
    toAbsoluteKbPageLinks
  } from '../../utils/kb-lesson-reading-utils';
  import { findKbHeadingTarget, revealKbHeading, waitForKbHeadingTarget } from '../../utils/kb-heading-anchor-dom';
  import type { LessonKbCitation, LessonKbCitationPage } from '../../utils/types';
  import KbPageBlockSurface from '../kb-page-block-surface.svelte';
  import LessonKbPageIcon from './lesson-kb-page-icon.svelte';
  import { closeLessonNotePanel } from '../../utils/open-lesson-note';
  import { untrack } from 'svelte';

  interface Props {
    courseId: string;
    lessonId: string;
    citations: LessonKbCitation[];
    canOpenInKb: boolean;
  }

  let { courseId, lessonId, citations, canOpenInKb }: Props = $props();

  const PROGRESS_STEP = 25;
  const END_VISIBLE_MS = 2000;
  const END_RETRY_MS = 4000;
  const MAX_END_RETRIES = 10;

  const spacingClass = getReadingDensitySpacingClass(DEFAULT_READING_DENSITY);
  const blockHost: BlockViewHost = { videoPlayer: publicVideoPlayer };

  let kbPage = $state<LessonKbCitationPage | null>(null);
  let isLoading = $state(false);
  let loadFailed = $state(false);
  let scrollEl = $state<HTMLElement | null>(null);
  let endEl = $state<HTMLElement | null>(null);
  let progress = $state(0);
  let lastSentProgress = -1;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  let endRetries = 0;

  const openId = $derived(kbLessonReading.openCitationId);
  const citation = $derived(citations.find((item) => item.id === openId) ?? null);
  const isRead = $derived(citation ? isKbCitationRead(citation) : false);
  const nextCitation = $derived(nextUnreadKbCitation(citations, openId));
  const viewBlocks = $derived(
    (kbPage?.blocks ?? []).map(
      (block) =>
        ({
          ...block,
          content: toAbsoluteKbPageLinks(block.content ?? '', (slug) => buildPublicKbPageUrl($currentOrg, slug))
        }) as BlockViewModel
    )
  );

  const coverUrl = $derived(
    kbPage ? (kbPage.coverImageUrl ?? kbPageCoverUrl(pickDefaultKbPageCover(kbPage.kbPageId).id, 1200)) : null
  );
  const isVerified = $derived(kbVerificationState(kbPage?.verifiedUntil).state === 'verified');
  const shownProgress = $derived(isRead ? 100 : Math.max(progress, citation?.read?.progress ?? 0));

  async function send(reachedEnd: boolean) {
    if (!openId) return;

    const isLessonComplete = await kbCitationsApi.recordRead(courseId, lessonId, openId, { progress, reachedEnd });
    if (isLessonComplete) lessonApi.applyServerCompletion(lessonId);
  }

  function handleScroll() {
    if (!scrollEl) return;

    const scrollable = scrollEl.scrollHeight - scrollEl.clientHeight;
    progress = scrollable <= 0 ? 100 : Math.min(100, Math.round((scrollEl.scrollTop / scrollable) * 100));
    if (progress >= lastSentProgress + PROGRESS_STEP && progress < 100) {
      lastSentProgress = progress;
      void send(false);
    }
  }

  function clearEndTimer() {
    clearTimeout(endTimer);
    endTimer = undefined;
  }

  function scheduleEnd(delay: number) {
    clearEndTimer();
    endTimer = setTimeout(() => {
      if (!openId || isRead || endRetries >= MAX_END_RETRIES) return;

      endRetries += 1;
      progress = 100;
      void send(true);
      scheduleEnd(END_RETRY_MS);
    }, delay);
  }

  async function loadPage(citationId: string) {
    isLoading = true;
    loadFailed = false;
    const loaded = await kbCitationsApi.loadCitationPage(courseId, lessonId, citationId);
    if (kbLessonReading.openCitationId !== citationId) return;

    kbPage = loaded;
    isLoading = false;
    loadFailed = !loaded;
    if (loaded) void kbCitationsApi.recordRead(courseId, lessonId, citationId, { progress: 0, reachedEnd: false });
  }

  $effect(() => {
    const citationId = openId;
    kbPage = null;
    progress = 0;
    lastSentProgress = 0;
    endRetries = 0;
    clearEndTimer();
    if (!citationId) return;

    untrack(closeLessonNotePanel);
    void loadPage(citationId);
  });

  $effect(() => {
    const section = kbLessonReading.openSection;
    const root = scrollEl;
    if (!section || !root || !kbPage) return;

    const waiting = waitForKbHeadingTarget(root, section);
    void waiting.promise.then((target) => {
      if (target) revealKbHeading(target.element);
      else root.scrollTo({ top: 0 });
    });

    return () => waiting.cancel();
  });

  /** Opens a link to a page the lesson cites in this reader, at the section it points at, instead of a new tab. */
  function handleContentClick(event: MouseEvent) {
    const target = findKbCitationLinkClick(event, citations, kbPageLinkOrigins($currentOrg));
    if (!target) return;

    event.preventDefault();
    if (target.citationId === openId && scrollEl) {
      const heading = findKbHeadingTarget(scrollEl, target.section);
      if (heading) revealKbHeading(heading.element);
      else scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
    }

    kbLessonReading.open(target.citationId, target.section);
  }

  $effect(() => {
    const root = scrollEl;
    if (!root) return;

    root.addEventListener('click', handleContentClick);

    return () => root.removeEventListener('click', handleContentClick);
  });

  $effect(() => {
    const target = endEl;
    const root = scrollEl;
    if (!target || !root || !kbPage) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isRead) scheduleEnd(END_VISIBLE_MS);
        else clearEndTimer();
      },
      { root, threshold: 0.5 }
    );
    observer.observe(target);

    return () => {
      observer.disconnect();
      clearEndTimer();
    };
  });
</script>

{#snippet publicVideoPlayer({ block }: BlockVideoPlayerProps)}
  <PublicBlockVideoPlayer
    {block}
    fallbackTitle={kbPage?.title ?? ''}
    resolveHlsUrl={(link) => link}
    onBeforeHlsLoad={async () => {}}
  />
{/snippet}

<Sheet.Root open={Boolean(openId)} onOpenChange={(open) => !open && kbLessonReading.close()}>
  <Sheet.Content
    side={isMobileStore.current ? 'bottom' : 'right'}
    hideClose
    class={isMobileStore.current
      ? 'h-[88dvh] gap-0 overflow-hidden rounded-t-2xl p-0'
      : 'w-full gap-0 overflow-hidden p-0 sm:max-w-[560px]'}
    data-testid="lesson-kb-reader"
  >
    <Sheet.Title class="sr-only">{citation ? displayKbPageTitle(citation.kbPageTitle) : ''}</Sheet.Title>
    <div class="ui:bg-muted h-[3px] shrink-0">
      <div
        class={isRead ? 'h-full bg-green-600' : 'ui:bg-primary h-full transition-[width]'}
        style:width="{shownProgress}%"
      ></div>
    </div>
    <div class="ui:text-muted-foreground flex shrink-0 items-center gap-1.5 border-b px-3 py-1.5 text-xs">
      <BookOpenIcon size={13} />
      <span class="truncate">{$t('kb.reading.knowledge_base')}</span>
      {#if kbPage?.spaceName}
        <ChevronRightIcon size={12} class="hidden shrink-0 sm:block" />
        <span class="hidden truncate sm:inline">{kbPage.spaceName}</span>
      {/if}
      <span class="flex-1"></span>
      {#if citation?.isRequired}
        <span
          class="inline-flex h-[18px] shrink-0 items-center gap-1 rounded bg-red-50 px-1.5 text-[11px] font-semibold whitespace-nowrap text-red-600 dark:bg-red-500/10 dark:text-red-400"
        >
          <FlagIcon size={11} class="custom" />
          {$t('kb.reading.required_for_lesson')}
        </span>
      {/if}
      {#if canOpenInKb && kbPage}
        <IconButton
          variant="ghost"
          size="icon-sm"
          href={resolve(`${$currentOrgPath}/kb/${kbPage.kbPageId}`, {})}
          aria-label={$t('kb.reading.open_in_kb')}
          tooltip={$t('kb.reading.open_in_kb')}
        >
          <ExternalLinkIcon size={14} />
        </IconButton>
      {/if}
      <IconButton
        variant="ghost"
        size="icon-sm"
        aria-label={$t('kb.reading.close')}
        onclick={() => kbLessonReading.close()}
      >
        <XIcon size={14} />
      </IconButton>
    </div>

    <div bind:this={scrollEl} class="min-h-0 flex-1 overflow-y-auto" onscroll={handleScroll}>
      {#if loadFailed && openId}
        <div class="flex flex-col items-center gap-3 py-16 text-sm" data-testid="lesson-kb-reader-error">
          <p class="ui:text-muted-foreground">{$t('kb.reading.load_error')}</p>
          <Button variant="outline" size="sm" onclick={() => openId && loadPage(openId)}
            >{$t('kb.reading.retry')}</Button
          >
        </div>
      {:else if isLoading || !kbPage}
        <div class="flex justify-center py-16"><Spinner /></div>
      {:else}
        <img src={coverUrl} alt="" class="h-[84px] w-full object-cover" />
        <div class="px-5 pb-8 md:px-9">
          <LessonKbPageIcon icon={kbPage.icon} class="relative -mt-[22px] size-11 rounded-[10px] text-2xl" />
          <h2 class="mt-2.5 text-[22px] leading-tight font-semibold tracking-tight">
            {displayKbPageTitle(kbPage.title)}
          </h2>
          <p class="ui:text-muted-foreground mt-1.5 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {#if kbPage.ownerFullname}<span>{kbPage.ownerFullname}</span>{/if}
            {#if isVerified}
              <span class="inline-flex items-center gap-1"><BadgeCheckIcon size={12} />{$t('kb.reading.verified')}</span
              >
            {/if}
            <span>{$t('kb.reading.minutes_read', { count: kbPage.readingMinutes })}</span>
            <span>{$t('kb.reading.updated', { time: calDateDiff(kbPage.updatedAt) })}</span>
          </p>
          {#if kbPage.note}
            <div
              class="ui:border-primary ui:bg-primary/5 mb-2 rounded-r-lg border-l-[3px] px-2.5 py-1.5 text-[12.5px]"
              data-testid="lesson-kb-reader-note"
            >
              <span class="font-semibold">{$t('kb.reading.why_read')}</span>
              {kbPage.note}
            </div>
          {/if}
          {#if kbPage.isOutdated}
            <div
              class="mb-2 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
              data-testid="lesson-kb-reader-drift"
            >
              <HistoryIcon size={14} class="custom mt-0.5 shrink-0" />
              <p>
                <span class="font-semibold">{$t('kb.reading.updated_after_lesson_title')}</span>
                {$t('kb.reading.updated_after_lesson_body')}
              </p>
            </div>
          {/if}
          <KbPageBlockSurface changedBlockIds={kbPage.isOutdated ? kbPage.highlightBlockIds : []}>
            <BlockReader
              blocks={viewBlocks}
              host={blockHost}
              {spacingClass}
              showRail={false}
              emptyTitle={$t('kb.public.empty_title')}
              emptyDescription={$t('kb.public.empty_description')}
            />
          </KbPageBlockSurface>
          <div bind:this={endEl} class="h-px" aria-hidden="true"></div>
        </div>
      {/if}
    </div>

    <div class="ui:text-muted-foreground flex shrink-0 items-center gap-2 border-t px-3.5 py-2 text-xs">
      {#if isRead}
        <span
          class="inline-flex h-[20px] items-center gap-1 rounded bg-green-50 px-1.5 text-[11px] font-semibold text-green-700 dark:bg-green-500/10 dark:text-green-400"
          data-testid="lesson-kb-reader-read"
        >
          <CheckIcon size={11} strokeWidth={3} class="custom" />
          {$t('kb.reading.read')}
        </span>
      {:else}
        <span class="ui:bg-muted h-1 w-20 overflow-hidden rounded-full">
          <span class="ui:bg-primary block h-full rounded-full" style:width="{shownProgress}%"></span>
        </span>
        <span class="hidden sm:inline">{$t('kb.reading.reach_end', { percent: shownProgress })}</span>
      {/if}
      <span class="flex-1"></span>
      {#if nextCitation}
        <span class="hidden sm:inline">{$t('kb.reading.next')}</span>
        <Button
          variant="outline"
          size="sm"
          class="h-7 max-w-60 text-xs"
          onclick={() => kbLessonReading.open(nextCitation.id)}
        >
          <span aria-hidden="true">{nextCitation.kbPageIcon ?? '📄'}</span>
          <span class="truncate">{displayKbPageTitle(nextCitation.kbPageTitle)}</span>
          <ChevronRightIcon size={12} />
        </Button>
      {:else}
        <Button variant="outline" size="sm" class="h-7 text-xs" onclick={() => kbLessonReading.close()}>
          <ChevronLeftIcon size={12} />
          {$t('kb.reading.back_to_lesson')}
        </Button>
      {/if}
    </div>
  </Sheet.Content>
</Sheet.Root>
