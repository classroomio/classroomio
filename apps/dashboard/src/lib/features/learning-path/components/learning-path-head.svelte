<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import { ComboButton } from '@cio/ui/custom/combo-button';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import ImageIcon from '@lucide/svelte/icons/image';
  import { learnerPathStore } from '../api/learning-path.svelte';
  import { LearningPathBadge, LearningPathProgress, DEFAULT_LEARNING_PATH_BANNER_IMAGE } from '@cio/ui';
  import { t } from '$lib/utils/functions/translations';
  import BookIcon from '@lucide/svelte/icons/book-open';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import LockKeyholeIcon from '@lucide/svelte/icons/lock';
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-right';

  interface Props {
    pathId: string;
    name: string;
    description: string;
    coverGradient?: string;
    coverImage?: string;
    coverImageAlt?: string | null;
    courseCount: number;
    durationLabel?: string;
    sequentialUnlock: boolean;
    certificateEnabled: boolean;
    certificateAvailable: boolean;
    progressPercent: number;
    coursesCompleted: number;
    isComplete?: boolean;
    nextCourseTitle?: string | null;
    isPublic?: boolean;
    enrollHref?: string;
    ctaDisabled?: boolean;
  }

  let {
    pathId,
    name,
    description,
    coverGradient = 'linear-gradient(135deg, oklch(0.488 0.243 264.376), oklch(0.623 0.214 259.815))',
    coverImage,
    coverImageAlt = null,
    courseCount,
    durationLabel,
    sequentialUnlock,
    certificateEnabled,
    certificateAvailable,
    progressPercent,
    coursesCompleted,
    isComplete = false,
    nextCourseTitle = null,
    isPublic = false,
    enrollHref = '#',
    ctaDisabled = false
  }: Props = $props();
</script>

<div class="@container">
  <div class="flex flex-col overflow-hidden rounded-md border @3xl:flex-row">
    <div
      class="relative flex aspect-video w-full shrink-0 items-center justify-center overflow-hidden @3xl:aspect-auto @3xl:w-72"
      style="background: {coverGradient}"
    >
      <img
        src={coverImage || DEFAULT_LEARNING_PATH_BANNER_IMAGE}
        alt={coverImage ? (coverImageAlt ?? '') : ''}
        loading="lazy"
        class="absolute inset-0 h-full w-full object-cover"
      />
      <LearningPathBadge label={$t('learningPath.badge.learning_path')} onCover class="absolute top-3 left-3" />
    </div>

    <div class="flex min-w-0 flex-1 flex-col p-5">
      <h1 class="text-lg font-semibold tracking-tight">{name}</h1>
      <p class="ui:text-muted-foreground mt-1 text-sm leading-relaxed">
        {description}
      </p>

      <div class="ui:text-muted-foreground mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <span class="inline-flex items-center gap-1">
          <BookIcon class="size-3.5" />
          {courseCount}
          {courseCount === 1 ? $t('learningPath.card.course') : $t('learningPath.card.courses')}
        </span>
        {#if durationLabel}
          <span class="inline-flex items-center gap-1">
            <ClockIcon class="size-3.5" />
            {durationLabel}
          </span>
        {/if}
        {#if sequentialUnlock}
          <span class="inline-flex items-center gap-1">
            <LockKeyholeIcon class="size-3.5" />
            {$t('learningPath.detail.sequential')}
          </span>
        {/if}
        {#if certificateEnabled}
          <span class="inline-flex items-center gap-1">
            <BadgeCheckIcon class="size-3.5" />
            {$t('learningPath.detail.certificate_on_completion')}
          </span>
        {/if}
      </div>

      {#if !isPublic}
        <div class="mt-5">
          <div class="mb-1.5 flex items-center justify-between gap-3">
            <div class="flex items-baseline gap-2 text-sm">
              <span class="ui:text-muted-foreground">{$t('learningPath.progress.label')}</span>
              <span class="tnum font-semibold">
                {coursesCompleted}
                {$t('learningPath.card.of')}
                {courseCount}
                {$t('learningPath.detail.courses_complete')}
              </span>
            </div>
            <span class="tnum text-sm font-bold">{progressPercent}%</span>
          </div>
          <LearningPathProgress value={progressPercent} />

          <div class="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p class="ui:text-muted-foreground min-w-0 flex-1 text-xs {isComplete ? '' : 'truncate'}">
              {#if isComplete}
                <span class="font-medium text-emerald-600 dark:text-emerald-400"
                  >{coursesCompleted < courseCount
                    ? $t('learningPath.detail.completed_with_unfinished_courses')
                    : $t('learningPath.detail.all_courses_complete')}</span
                >
              {:else if nextCourseTitle}
                <span class="ui:text-foreground font-medium">{$t('learningPath.hero.up_next')}:</span>
                {nextCourseTitle}
              {/if}
            </p>
            {#if isComplete}
              {#if certificateAvailable}
                <ComboButton
                  label={$t('course.navItem.certificates.download_certificate')}
                  menuLabel={$t('course.navItem.certificates.download_certificate')}
                  testId="path-head-certificate-download"
                  loading={learnerPathStore.isDownloadingCertificate}
                  onSelect={() => learnerPathStore.downloadCertificate(pathId, name, 'pdf')}
                  items={[
                    {
                      id: 'pdf',
                      label: $t('course.navItem.certificates.editor.download_pdf'),
                      icon: DownloadIcon,
                      onSelect: () => learnerPathStore.downloadCertificate(pathId, name, 'pdf')
                    },
                    {
                      id: 'png',
                      label: $t('course.navItem.certificates.editor.download_png'),
                      icon: ImageIcon,
                      onSelect: () => learnerPathStore.downloadCertificate(pathId, name, 'png')
                    }
                  ]}
                />
              {/if}
            {:else}
              <Button
                href={ctaDisabled ? undefined : enrollHref}
                disabled={ctaDisabled}
                variant="default"
                size="default"
                class="shrink-0"
              >
                {coursesCompleted === 0
                  ? $t('learningPath.hero.start_learning')
                  : $t('learningPath.hero.continue_learning')}
                <ArrowUpRightIcon class="size-4" />
              </Button>
            {/if}
          </div>
        </div>
      {:else}
        <div class="mt-5">
          <Button href={enrollHref} variant="default" size="default">
            {$t('learningPath.detail.enroll')}
            <ArrowUpRightIcon class="size-4" />
          </Button>
        </div>
      {/if}
    </div>
  </div>
</div>
