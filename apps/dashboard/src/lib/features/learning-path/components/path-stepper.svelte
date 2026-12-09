<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { ComboButton } from '@cio/ui/custom/combo-button';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import ImageIcon from '@lucide/svelte/icons/image';
  import { DEFAULT_COURSE_BANNER_IMAGE } from '@cio/ui';
  import { Progress } from '@cio/ui/base/progress';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { getStudentCourseContinuePath } from '$features/course/utils/student-course-navigation';
  import { learnerPathStore } from '../api/learning-path.svelte';
  import type { PathJourneyCourse } from '$features/lms/utils/types';
  import BookIcon from '@lucide/svelte/icons/book-open';
  import CheckIcon from '@lucide/svelte/icons/check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import CertificateIcon from '@lucide/svelte/icons/badge-check';
  import PlayIcon from '@lucide/svelte/icons/play';
  import { SERIES_RAIL_STEP_MS, seriesRailNodeDelay, seriesRailSegmentDelay } from '@cio/ui/custom/org-landing-page';
  import PauseIcon from '@lucide/svelte/icons/pause';
  import PathCourseMeta from './path-course-meta.svelte';

  interface Props {
    courses: PathJourneyCourse[];
    courseHref?: (position: number) => string;
    publicId?: string | null;
    certificateEnabled: boolean;
    certificateTitle: string;
    certificateAvailable: boolean;
    isPaused?: boolean;
  }

  let {
    courses,
    courseHref,
    certificateEnabled,
    certificateTitle,
    certificateAvailable,
    publicId = null,
    isPaused = false
  }: Props = $props();

  const resolveCourseHref = (course: PathJourneyCourse) => {
    if (courseHref) return courseHref(course.position);
    return getStudentCourseContinuePath(course.courseId, publicId);
  };

  const isCompleted = (course: PathJourneyCourse) => course.status === 'COMPLETED';
  const isLocked = (course: PathJourneyCourse) => course.status === 'LOCKED';
  const canOpen = (course: PathJourneyCourse) => !isLocked(course) && !isPaused;
  const isCurrent = (course: PathJourneyCourse) => course.status === 'IN_PROGRESS' || course.status === 'NOT_STARTED';
  const lessonsLabel = (course: PathJourneyCourse) =>
    `${course.lessonsCompleted} / ${course.lessonsTotal} ${$t('learningPath.detail.lessons')}`;
  const exercisesLabel = (course: PathJourneyCourse) =>
    `${course.exercisesCompleted} / ${course.exercisesTotal} ${$t('learningPath.detail.exercises')}`;

  let activeIndex = $state(-1);
  let previousIndex = $state(-1);

  function activate(index: number) {
    if (index === activeIndex) return;

    previousIndex = activeIndex;
    activeIndex = index;
  }

  function handleFocusOut(event: FocusEvent) {
    const list = event.currentTarget as HTMLElement;
    if (list.contains(event.relatedTarget as Node | null)) return;

    activate(-1);
  }

  const nodeDelay = (index: number) => `transition-delay: ${seriesRailNodeDelay(index, previousIndex, activeIndex)}ms;`;
  const segmentDelay = (index: number) =>
    `transition-delay: ${seriesRailSegmentDelay(index, previousIndex, activeIndex)}ms;`;
</script>

<ol
  class="relative"
  onpointerleave={() => activate(-1)}
  onfocusout={handleFocusOut}
  style="--series-rail-step: {SERIES_RAIL_STEP_MS}ms;"
>
  {#each courses as course, index}
    {@const hasSegment = index < courses.length - 1 || certificateEnabled}
    <li
      class={cn('relative flex gap-5', hasSegment && 'pb-3')}
      onpointerenter={() => activate(index)}
      onfocusin={() => activate(index)}
    >
      {#if hasSegment}
        <span
          class={cn(
            'absolute top-9 bottom-0 left-[calc(1.125rem-1px)] w-0.5 overflow-hidden',
            isCompleted(course) ? 'bg-emerald-500/40' : 'ui:bg-border'
          )}
          aria-hidden="true"
        >
          <span
            class={cn(
              'ui:bg-primary absolute inset-0 origin-top transition-transform duration-[var(--series-rail-step)] ease-linear motion-reduce:transition-none',
              index < activeIndex ? 'scale-y-100' : 'scale-y-0'
            )}
            style={segmentDelay(index)}
          ></span>
        </span>
      {/if}
      <div
        class={cn(
          'relative z-[1] flex size-9 shrink-0 items-center justify-center rounded-full border text-sm font-semibold tabular-nums transition-colors duration-[var(--series-rail-step)] motion-reduce:transition-none',
          index <= activeIndex
            ? 'ui:border-primary ui:bg-primary ui:text-primary-foreground'
            : isCompleted(course)
              ? 'border-emerald-500/30 bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
              : isLocked(course)
                ? 'ui:border-border ui:bg-muted ui:text-muted-foreground'
                : 'ui:border-primary/40 ui:bg-background ui:text-primary'
        )}
        style={nodeDelay(index)}
        aria-hidden="true"
      >
        {index + 1}
      </div>

      <!-- course card -->
      <article
        class={cn(
          'mb-1 flex flex-1 gap-4 rounded-xl border p-4 transition-colors',
          'relative',
          isLocked(course) ? 'opacity-75' : 'ui:hover:border-primary/40',
          isCurrent(course) ? 'ui:border-primary/30' : ''
        )}
      >
        {#if canOpen(course)}
          <a href={resolveCourseHref(course)} aria-hidden="true" tabindex="-1" class="absolute inset-0 z-[1]"></a>
        {/if}
        <a
          href={canOpen(course) ? resolveCourseHref(course) : undefined}
          class={cn(
            'ui:bg-card relative z-10 flex h-14 w-20 shrink-0 items-center justify-center overflow-hidden rounded-lg',
            !canOpen(course) && 'pointer-events-none'
          )}
          aria-label={course.title}
        >
          <img
            src={DEFAULT_COURSE_BANNER_IMAGE}
            alt=""
            aria-hidden="true"
            loading="lazy"
            class="absolute inset-0 h-full w-full object-cover"
          />
          {#if course.coverImage || course.logo}
            <img
              src={course.coverImage || course.logo}
              alt={course.coverImage ? course.coverImageAlt : ''}
              loading="lazy"
              class="absolute inset-0 h-full w-full object-cover"
            />
          {/if}
          {#if isLocked(course)}
            <div class="absolute inset-0 flex items-center justify-center bg-black/30">
              <LockIcon class="custom ui:text-white size-5" color="white" />
            </div>
          {/if}
        </a>

        <div class="flex min-w-0 flex-1 flex-col">
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
            {#if isCompleted(course)}
              <Badge
                variant="outline"
                class="gap-1 border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
              >
                <CheckIcon class="custom size-3" />
                {$t('learningPath.enrollment.completed')}
              </Badge>
            {:else if isLocked(course) && isPaused}
              <Badge variant="outline" class="ui:border-border ui:bg-muted ui:text-muted-foreground gap-1">
                <PauseIcon class="size-3" />
                {$t('learningPath.learner.paused.badge')}
              </Badge>
            {:else if isLocked(course)}
              <Badge variant="outline" class="ui:border-border ui:bg-muted ui:text-muted-foreground gap-1">
                <LockIcon class="custom size-3" />
                {$t('learningPath.enrollment.locked')}
              </Badge>
            {:else if course.progress > 0}
              <Badge variant="outline" class="ui:border-primary/30 ui:bg-primary/10 ui:text-primary gap-1">
                <PlayIcon class="custom size-3" />
                {$t('learningPath.enrollment.in_progress')}
              </Badge>
            {:else}
              <Badge variant="outline" class="ui:text-muted-foreground gap-1">
                {$t('learningPath.enrollment.not_started')}
              </Badge>
            {/if}
          </div>

          <a href={canOpen(course) ? resolveCourseHref(course) : undefined} class="relative z-10 mt-1 w-fit">
            <h3 class="text-sm leading-snug font-semibold {canOpen(course) ? 'ui:hover:text-primary' : ''}">
              {course.title}
            </h3>
          </a>

          <div class="ui:text-muted-foreground mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
            {#if isLocked(course)}
              <span class="inline-flex items-center gap-1">
                <BookIcon class="size-3.5" />
                {course.lessonsTotal}
                {$t('learningPath.enrollment.lessons_label')}
              </span>
              {#if isPaused}
                <span class="inline-flex items-center gap-1">
                  <PauseIcon class="size-3.5" />
                  {$t('learningPath.learner.paused.course_locked')}
                </span>
              {:else}
                <span class="inline-flex items-center gap-1">
                  <LockIcon class="custom size-3.5" />
                  {$t('learningPath.detail.unlocks_after')}
                  {String(course.position - 1)}
                  {course.position - 1 === 1 ? $t('learningPath.card.course') : $t('learningPath.card.courses')}
                </span>
              {/if}
            {:else}
              {#if course.lessonsTotal > 0}
                <span class="inline-flex items-center gap-1">
                  <BookIcon class="size-3.5" />
                  {lessonsLabel(course)}
                </span>
              {/if}
              {#if course.exercisesTotal > 0}
                <span class="inline-flex items-center gap-1">
                  <CheckIcon class="custom size-3.5" />
                  {exercisesLabel(course)}
                </span>
              {/if}
            {/if}
          </div>

          <PathCourseMeta {course} />

          {#if !isLocked(course)}
            <div class="mt-3 flex items-center gap-2">
              <Progress value={course.progress} class="h-1.5 flex-1 rounded-full" />
              <span class="tnum w-8 shrink-0 text-right text-xs font-semibold">{course.progress}%</span>
            </div>
          {/if}
        </div>

        <div class="relative z-10 flex shrink-0 flex-col items-end justify-between py-0.5">
          {#if isCurrent(course)}
            <Button
              href={isPaused ? undefined : resolveCourseHref(course)}
              disabled={isPaused}
              variant="default"
              size="sm"
            >
              {course.progress > 0 ? $t('learningPath.hero.continue_learning') : $t('learningPath.hero.start_learning')}
            </Button>
          {:else if isCompleted(course) && course.certificateAvailable}
            <Button href={`/courses/${course.courseId}/certificates`} variant="outline" size="sm">
              {$t('learningPath.card.view_certificate')}
            </Button>
          {:else if isCompleted(course)}
            <Button
              href={isPaused ? undefined : resolveCourseHref(course)}
              disabled={isPaused}
              variant="outline"
              size="sm"
            >
              {$t('learningPath.ribbon.go_to_course')}
            </Button>
          {:else}
            <Button variant="secondary" size="sm" disabled>
              {#if isPaused}
                <PauseIcon class="size-3.5" />
                {$t('learningPath.learner.paused.badge')}
              {:else}
                <LockIcon class="custom size-3.5" />
                {$t('learningPath.enrollment.locked')}
              {/if}
            </Button>
          {/if}
        </div>
      </article>
    </li>
  {/each}

  {#if certificateEnabled}
    <li
      class="relative flex gap-5"
      onpointerenter={() => activate(courses.length)}
      onfocusin={() => activate(courses.length)}
    >
      <div
        class={cn(
          'relative z-[1] flex size-9 shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--series-rail-step)] motion-reduce:transition-none',
          courses.length <= activeIndex
            ? 'ui:border-primary ui:bg-primary ui:text-primary-foreground'
            : certificateAvailable
              ? 'border-emerald-500/30 bg-emerald-50 text-emerald-600 dark:bg-emerald-950 dark:text-emerald-400'
              : 'ui:border-border ui:bg-muted ui:text-muted-foreground'
        )}
        style={nodeDelay(courses.length)}
      >
        <CertificateIcon class="size-4" />
      </div>

      <div
        class={cn(
          'mb-1 flex flex-1 items-center gap-4 rounded-xl border border-dashed p-4',
          certificateAvailable ? 'border-emerald-500/30 bg-emerald-500/5' : 'ui:border-muted'
        )}
      >
        <div class="ui:bg-muted ui:text-muted-foreground flex size-11 shrink-0 items-center justify-center rounded-lg">
          <CertificateIcon class="size-5" />
        </div>
        <div class="flex-1">
          <p class="text-sm font-semibold">{certificateTitle}</p>
          <p class="ui:text-muted-foreground text-xs">
            {certificateAvailable
              ? $t('learningPath.detail.certificate_earned')
              : $t('learningPath.detail.certificate_hint', { count: String(courses.length) })}
          </p>
        </div>
        {#if certificateAvailable}
          <ComboButton
            label={$t('course.navItem.certificates.download_certificate')}
            menuLabel={$t('course.navItem.certificates.download_certificate')}
            testId="path-certificate-download"
            loading={learnerPathStore.isDownloadingCertificate}
            onSelect={() => learnerPathStore.downloadCertificate(publicId ?? '', certificateTitle, 'pdf')}
            items={[
              {
                id: 'pdf',
                label: $t('course.navItem.certificates.editor.download_pdf'),
                icon: DownloadIcon,
                onSelect: () => learnerPathStore.downloadCertificate(publicId ?? '', certificateTitle, 'pdf')
              },
              {
                id: 'png',
                label: $t('course.navItem.certificates.editor.download_png'),
                icon: ImageIcon,
                onSelect: () => learnerPathStore.downloadCertificate(publicId ?? '', certificateTitle, 'png')
              }
            ]}
          />
        {/if}
      </div>
    </li>
  {/if}
</ol>
