<script lang="ts">
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import { Button } from '@cio/ui/base/button';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { kbSourceProviderName } from '../utils/kb-source-utils';
  import type { KbPageCitingLesson, KbPageLessons } from '../utils/types';

  interface Props {
    lessons: KbPageLessons;
    isConfirming?: boolean;
    onOpenLesson: (lesson: KbPageCitingLesson) => void;
    onConfirm: () => void;
  }

  let { lessons, isConfirming = false, onOpenLesson, onConfirm }: Props = $props();

  const outdatedLessons = $derived(lessons.lessons.filter((lesson) => lesson.isOutdated));
  const courseTitles = $derived([...new Set(outdatedLessons.map((lesson) => lesson.courseTitle))]);
  const changedCount = $derived(lessons.changedBlockIds.length + lessons.removedBlockCount);
  const changedTime = $derived(lessons.changedSince ? calDateDiff(lessons.changedSince) : '');
</script>

<div
  class="mt-3 mb-1 flex gap-2.5 rounded-lg border border-amber-300/70 bg-amber-50 px-3 py-2.5 text-[13px] leading-relaxed text-amber-950 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-100"
  role="status"
  data-testid="kb-page-drift-notice"
>
  <TriangleAlertIcon size={16} class="custom mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
  <div class="min-w-0 flex-1">
    <p>
      <b class="font-semibold">
        {#if lessons.changedInSource}
          {$t('kb.lessons.notice_changed_in_source', {
            source: kbSourceProviderName(lessons.changedInSource),
            time: changedTime
          })}
        {:else}
          {$t('kb.lessons.notice_changed', { count: changedCount, time: changedTime })}
        {/if}
      </b>
      {#if courseTitles.length > 0}
        {$t('kb.lessons.notice_lessons', { count: lessons.outdatedLessonCount, course: courseTitles.join(', ') })}
      {:else}
        {$t('kb.lessons.notice_lessons_other_courses', { count: lessons.outdatedLessonCount })}
      {/if}
      {#if lessons.highlightBlockIds.length > 0}
        {$t('kb.lessons.notice_highlighted')}
      {/if}
    </p>
    <div class="mt-2 flex flex-wrap gap-1.5">
      {#if outdatedLessons.length > 0}
        <DropdownMenu.Root>
          <DropdownMenu.Trigger>
            {#snippet child({ props })}
              <Button
                {...props}
                size="sm"
                variant="outline"
                class="h-7 bg-white px-2.5 text-[13px] dark:bg-transparent"
              >
                {$t('kb.lessons.review_lessons')}
                <ChevronDownIcon size={14} />
              </Button>
            {/snippet}
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="start" class="w-auto max-w-[32rem] min-w-64">
            <DropdownMenu.Label class="text-xs font-normal">
              {$t('kb.lessons.review_lessons_heading', { count: outdatedLessons.length })}
            </DropdownMenu.Label>
            {#each outdatedLessons as lesson (lesson.lessonId)}
              <DropdownMenu.Item onSelect={() => onOpenLesson(lesson)} class="gap-1 text-[13px]">
                <span class="ui:text-muted-foreground max-w-[60%] truncate">{lesson.courseTitle}</span>
                <ChevronRightIcon size={12} class="ui:text-muted-foreground shrink-0" />
                <span class="min-w-0 truncate">{lesson.lessonTitle}</span>
              </DropdownMenu.Item>
            {/each}
          </DropdownMenu.Content>
        </DropdownMenu.Root>
      {/if}
      <Button size="sm" variant="ghost" class="h-7 px-2.5 text-[13px]" loading={isConfirming} onclick={onConfirm}>
        {$t('kb.lessons.still_right')}
      </Button>
    </div>
  </div>
</div>
