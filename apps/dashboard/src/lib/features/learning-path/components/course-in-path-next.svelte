<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import CheckIcon from '@lucide/svelte/icons/check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import LockOpenIcon from '@lucide/svelte/icons/lock-open';
  import { PathIcon } from '@cio/ui/custom/moving-icons';
  import { t } from '$lib/utils/functions/translations';
  import { learnerPathStore } from '../api/learning-path.svelte';
  import { getRequirementLabel } from '../utils/learner-path-display';
  import type { CourseInPathNextInfo } from './types';

  interface Props {
    pathHref: string;
    next?: CourseInPathNextInfo | null;
    isPathComplete?: boolean;
  }

  let { pathHref, next = null, isPathComplete = false }: Props = $props();

  const context = $derived(learnerPathStore.pathContext);
  const isPaused = $derived(context?.isPaused ?? false);
  const currentRequirementLabel = $derived(context ? getRequirementLabel(context.current.requirement) : null);
</script>

{#if next || isPathComplete}
  <div class="ui:border-border mt-6 mb-10 overflow-hidden rounded-xl border">
    <div class="ui:bg-muted/50 ui:border-border flex items-center gap-2 border-b px-4 py-2.5">
      <PathIcon size={14} class="ui:text-primary" />
      <span class="ui:text-muted-foreground text-xs font-medium tracking-[0.06em] uppercase">
        {$t('learningPath.ribbon.next_in_path')}
      </span>
    </div>

    {#if next}
      {#if next.isUnlocked}
        <div class="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap sm:gap-4">
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          >
            <LockOpenIcon class="custom size-5" />
          </div>
          <div class="min-w-0 flex-1">
            <span class="ui:text-muted-foreground text-[11px] font-semibold tracking-[0.06em] uppercase">
              {$t('learningPath.ribbon.next_course_position', { position: String(next.position) })}
            </span>
            <h4 class="truncate text-sm font-semibold">{next.title}</h4>
          </div>
          <Button href={next.href} variant="default" size="sm" class="shrink-0">
            <LockOpenIcon class="custom size-3.5" />
            {$t('learningPath.ribbon.go_to_course')}
          </Button>
        </div>
      {:else}
        <div class="flex flex-wrap items-center gap-3 p-4 sm:flex-nowrap sm:gap-4">
          <div
            class="ui:bg-muted ui:text-muted-foreground flex size-11 shrink-0 items-center justify-center rounded-lg"
          >
            <LockIcon class="custom size-5" />
          </div>
          <div class="min-w-0 flex-1">
            <span class="ui:text-muted-foreground text-[11px] font-semibold tracking-[0.06em] uppercase">
              {$t('learningPath.ribbon.next_course_position', { position: String(next.position) })}
            </span>
            <h4 class="truncate text-sm font-semibold">{next.title}</h4>
            <p class="ui:text-muted-foreground mt-0.5 text-xs">
              {#if isPaused}
                {$t('learningPath.learner.paused.course_locked')}
              {:else if currentRequirementLabel}
                {$t('learningPath.learner.unlocks_after_requirement', {
                  requirement: $t(currentRequirementLabel.key, currentRequirementLabel.params)
                })}
              {:else if next.unlocksAfterCurrent && next.remainingLessons + next.remainingExercises === 0}
                {$t('learningPath.ribbon.unlocks_after_finish_no_count')}
              {:else if next.unlocksAfterCurrent}
                {$t('learningPath.ribbon.unlocks_after_finish', {
                  lessons: String(next.remainingLessons),
                  exercises: String(next.remainingExercises)
                })}
              {:else}
                {$t('learningPath.ribbon.unlocks_after_earlier')}
              {/if}
            </p>
          </div>
          <Button disabled variant="outline" size="sm" class="shrink-0">
            <LockIcon class="custom size-3.5" />
            {$t('learningPath.ribbon.locked')}
          </Button>
        </div>
      {/if}
    {:else}
      <div class="flex flex-wrap items-center justify-between gap-3 p-4">
        <div class="flex min-w-0 items-center gap-3">
          <div
            class="flex size-11 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
          >
            <CheckIcon class="custom size-5" strokeWidth={2.5} />
          </div>
          <p class="ui:text-muted-foreground min-w-0 text-sm">{$t('learningPath.ribbon.path_complete')}</p>
        </div>
        <Button href={pathHref} variant="outline" size="sm" class="shrink-0">
          {$t('learningPath.ribbon.view_path')}
        </Button>
      </div>
    {/if}
  </div>
{/if}
