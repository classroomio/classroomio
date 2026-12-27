<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import { CircleCheckIcon } from '$features/ui/icons';
  import { Button } from '@cio/ui/base/button';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { PercentRingProgress } from '@cio/ui/custom/percent-ring-progress';
  import { get } from 'svelte/store';
  import { isCourseLearnerView } from '$lib/utils/store/app';
  import { getStudentContentLockReason } from '$features/ai-assistant/utils/content-ask-ai-bar';
  import { getStudentContentLockTitleKey } from '$features/course/utils/content-lock-utils';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi, lessonApi } from '$features/course/api';
  import { getOrderedNavigableContent, getContentRoute } from '$features/course/utils/content';
  import { ContentType } from '@cio/utils/constants/content';
  import { snackbar } from '$features/ui/snackbar/store';
  import type { CourseContentItem } from '$features/course/utils/types';
  import { toggleLessonCompletion } from '$features/course/utils/toggle-lesson-completion';
  import { getLessonCompletionState } from '$features/course/utils/lesson-completion-state';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { kbCitationsApi, kbLessonReading } from '$features/kb/api';
  import { getKbRequiredReading } from '$features/kb/utils/kb-lesson-reading-utils';
  import { displayKbPageTitle } from '$features/kb/utils/kb-page-list-utils';

  interface Props {
    lessonId?: string;
    courseId: string;
    /** When on an exercise page, pass this to show prev/next content in content order (no mark-complete). */
    exerciseId?: string;
    /** When on an activity page, pass this to show prev/next content in content order (no mark-complete). */
    activityId?: string;
    /** When false, hide prev/next chevrons (mobile bottom nav already has them). */
    showPrevNext?: boolean;
  }

  let { lessonId, courseId, exerciseId, activityId, showPrevNext = true }: Props = $props();

  let isMarkingComplete = $state(false);

  const navigableContentItems = $derived(getOrderedNavigableContent(courseApi.course));

  const lessonItems = $derived(navigableContentItems.filter((item) => item.type === ContentType.Lesson));

  /** Prev/next content items in full content order (immediate neighbors; locked content is hidden in the UI so we don't skip). */
  const prevNextContent = $derived.by(() => {
    const currentId = lessonId ?? exerciseId ?? activityId;
    const currentType = lessonId
      ? ContentType.Lesson
      : exerciseId
        ? ContentType.Exercise
        : activityId
          ? ContentType.Activity
          : null;
    if (!currentId || !currentType) return { prev: null, next: null };
    const idx = navigableContentItems.findIndex((item) => item.type === currentType && item.id === currentId);
    if (idx < 0) return { prev: null, next: null };
    return {
      prev: navigableContentItems[idx - 1] ?? null,
      next: navigableContentItems[idx + 1] ?? null
    };
  });

  function getNavigableLockReason(target: CourseContentItem | null) {
    if (!target) return null;

    if (target.type === ContentType.Section) return null;

    return getStudentContentLockReason(courseApi.course, target.id, target.type);
  }

  function goToContent(target: CourseContentItem | null) {
    if (!target) return;

    const lockReason = getNavigableLockReason(target);

    if (get(isCourseLearnerView) && lockReason) {
      snackbar.error(getStudentContentLockTitleKey(lockReason));
      return;
    }

    const courseIdResolved = courseApi.course?.id;
    if (!courseIdResolved) return;
    const path = getContentRoute(courseIdResolved, target);
    if (!path) return;
    goto(resolve(path, {}));
  }

  const isPrevDisabled = $derived(!prevNextContent.prev);
  const isNextDisabled = $derived(!prevNextContent.next);
  const prevNavLockReason = $derived($isCourseLearnerView ? getNavigableLockReason(prevNextContent.prev) : null);
  const nextNavLockReason = $derived($isCourseLearnerView ? getNavigableLockReason(prevNextContent.next) : null);
  const isPrevNavBlocked = $derived(Boolean(prevNavLockReason));
  const isNextNavBlocked = $derived(Boolean(nextNavLockReason));
  const prevNavTooltip = $derived(
    prevNavLockReason
      ? $t(getStudentContentLockTitleKey(prevNavLockReason))
      : $t('course.navItem.lessons.prev_shortcut')
  );
  const nextNavTooltip = $derived(
    nextNavLockReason
      ? $t(getStudentContentLockTitleKey(nextNavLockReason))
      : $t('course.navItem.lessons.next_shortcut')
  );
  const showMarkComplete = $derived(!!lessonId && !exerciseId);

  const currentLessonItem = $derived(lessonId ? (lessonItems.find((l) => l.id === lessonId) ?? null) : null);
  const contentLockReason = $derived(
    lessonId ? getStudentContentLockReason(courseApi.course, lessonId, ContentType.Lesson) : null
  );
  const completionState = $derived(
    getLessonCompletionState({
      contentItem: currentLessonItem,
      isLearnerView: $isCourseLearnerView,
      lockReason: contentLockReason,
      loadedLesson: lessonApi.lesson
    })
  );
  const isLessonComplete = $derived(completionState.isLessonComplete);
  const isLessonLocked = $derived(completionState.isLessonLocked);
  const isVideoWatchLesson = $derived(completionState.isVideoWatchLesson);
  const watchedPercent = $derived.by(() => {
    const progress = lessonApi.lesson?.watchProgress;
    if (progress?.isComplete) return 100;

    if (typeof progress?.watchedPercent === 'number') {
      return progress.watchedPercent;
    }

    const durationSeconds = progress?.durationSeconds;
    if (durationSeconds && durationSeconds > 0) {
      return Math.min(100, ((progress?.watchedSeconds ?? 0) / durationSeconds) * 100);
    }

    return 0;
  });

  const watchedPercentDisplay = $derived(Math.round(watchedPercent));

  const watchVideosRequired = $derived(lessonApi.lesson?.watchProgress?.videosRequired ?? 0);
  const watchVideosComplete = $derived(lessonApi.lesson?.watchProgress?.videosComplete ?? 0);
  const isVideoWatchComplete = $derived(isVideoWatchLesson && (lessonApi.lesson?.watchProgress?.isComplete ?? false));
  const showVideoWatchCompleteState = $derived(
    (isVideoWatchComplete && !isKbReadingBlocking) || (isVideoWatchLesson && isLessonComplete)
  );
  const isMarkCompleteDisabled = $derived(
    isMarkingComplete || isLessonLocked || isLessonComplete || isVideoWatchLesson
  );
  const showWatchProgress = $derived(
    !!lessonId && $isCourseLearnerView && isVideoWatchLesson && !showVideoWatchCompleteState && !isLessonLocked
  );

  const kbRequiredReading = $derived(
    lessonId && kbCitationsApi.lessonCitationsLessonId === lessonId
      ? getKbRequiredReading(kbCitationsApi.lessonCitations?.citations ?? [])
      : null
  );
  const isKbReadingBlocking = $derived(
    $isCourseLearnerView && !isLessonComplete && !isLessonLocked && (kbRequiredReading?.unread.length ?? 0) > 0
  );
  const kbReadingTooltip = $derived(
    kbRequiredReading?.unread.length === 1
      ? $t('kb.reading.gate_one', { title: displayKbPageTitle(kbRequiredReading.unread[0].kbPageTitle) })
      : $t('kb.reading.gate_many', { count: kbRequiredReading?.unread.length ?? 0 })
  );

  const watchProgressTooltip = $derived(
    watchVideosRequired > 1
      ? t.get('course.navItem.lessons.watch_progress.videos_complete', {
          complete: watchVideosComplete,
          required: watchVideosRequired,
          percent: watchedPercentDisplay
        })
      : t.get('course.navItem.lessons.watch_progress.status', { percent: watchedPercentDisplay })
  );

  async function markLessonComplete(currentLessonId: string) {
    isMarkingComplete = true;
    await toggleLessonCompletion(courseId, currentLessonId);
    isMarkingComplete = false;
  }

  const INTERACTIVE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

  function handleKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented) return;

    const target = event.target as HTMLElement;
    if (INTERACTIVE_TAGS.has(target.tagName) || target.isContentEditable) return;
    if (target.closest('[role="dialog"], [role="alertdialog"]')) return;

    if (event.key === 'ArrowLeft' && !isPrevDisabled) {
      event.preventDefault();
      goToContent(prevNextContent.prev);
    } else if (event.key === 'ArrowRight' && !isNextDisabled) {
      event.preventDefault();
      goToContent(prevNextContent.next);
    }
  }
</script>

<svelte:window onkeydown={handleKeydown} />

{#snippet kbReadingGate()}
  {#if isKbReadingBlocking && kbRequiredReading}
    <Tooltip.Root>
      <Tooltip.Trigger>
        <button
          type="button"
          class="inline-flex shrink-0"
          aria-label={kbReadingTooltip}
          data-testid="lesson-kb-reading-gate"
          onclick={() => kbRequiredReading && kbLessonReading.open(kbRequiredReading.unread[0].id)}
        >
          <span
            class="grid size-[26px] place-items-center rounded-full"
            style:background="conic-gradient(var(--primary) {(kbRequiredReading.read / kbRequiredReading.total) *
              360}deg, var(--border) 0deg)"
          >
            <span class="ui:bg-background grid size-5 place-items-center rounded-full">
              <LockIcon size={11} />
            </span>
          </span>
        </button>
      </Tooltip.Trigger>
      <Tooltip.Content side="bottom" sideOffset={4}>
        {kbReadingTooltip}
      </Tooltip.Content>
    </Tooltip.Root>
  {/if}
{/snippet}

<div class="flex items-center gap-2">
  <Tooltip.Provider>
    {#if showWatchProgress}
      <Tooltip.Root>
        <Tooltip.Trigger>
          <span class="inline-flex shrink-0" aria-label={watchProgressTooltip}>
            <PercentRingProgress value={watchedPercent} size="small" />
          </span>
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom" sideOffset={4}>
          {watchProgressTooltip}
        </Tooltip.Content>
      </Tooltip.Root>
      {@render kbReadingGate()}
    {:else if showPrevNext && showMarkComplete && lessonId && !isLessonLocked && !isLessonComplete && !isVideoWatchLesson}
      {@render kbReadingGate()}
      <Button
        size="sm"
        variant="secondary"
        onclick={() => markLessonComplete(lessonId)}
        loading={isMarkingComplete}
        disabled={isMarkCompleteDisabled || showVideoWatchCompleteState || isKbReadingBlocking}
      >
        <CircleCheckIcon size={14} filled={isLessonComplete || showVideoWatchCompleteState} />
        <span class="text-xs">{$t('course.navItem.lessons.mark_as')} {$t('course.navItem.lessons.complete')}</span>
      </Button>
    {/if}

    {#if showPrevNext}
      <div class="flex items-center gap-1">
        <Tooltip.Root>
          <Tooltip.Trigger>
            <Button
              size="icon-sm"
              variant="outline"
              onclick={() => goToContent(prevNextContent.prev)}
              disabled={isPrevDisabled || isPrevNavBlocked}
              aria-label={$t('course.navItem.lessons.prev')}
            >
              <ChevronLeftIcon size={14} />
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" sideOffset={4}>
            {prevNavTooltip}
          </Tooltip.Content>
        </Tooltip.Root>

        <Tooltip.Root>
          <Tooltip.Trigger>
            <Button
              size="icon-sm"
              variant="outline"
              onclick={() => goToContent(prevNextContent.next)}
              disabled={isNextDisabled || isNextNavBlocked}
              aria-label={$t('course.navItem.lessons.next')}
            >
              <ChevronRightIcon size={14} />
            </Button>
          </Tooltip.Trigger>
          <Tooltip.Content side="bottom" sideOffset={4}>
            {nextNavTooltip}
          </Tooltip.Content>
        </Tooltip.Root>
      </div>
    {/if}
  </Tooltip.Provider>
</div>
