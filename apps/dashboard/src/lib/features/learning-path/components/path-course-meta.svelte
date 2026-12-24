<script lang="ts">
  import * as Avatar from '@cio/ui/base/avatar';
  import { Badge } from '@cio/ui/base/badge';
  import { cn } from '@cio/ui/tools';
  import CalendarClockIcon from '@lucide/svelte/icons/calendar-clock';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import FlagIcon from '@lucide/svelte/icons/flag';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import { t } from '$lib/utils/functions/translations';
  import type { PathJourneyCourse } from '$features/lms/utils/types';
  import {
    formatAuthorNames,
    getDueLabel,
    getDurationLabel,
    getRequirementLabel,
    isRequirementBlocked,
    type DueTone
  } from '../utils/learner-path-display';

  interface Props {
    course: PathJourneyCourse;
  }

  let { course }: Props = $props();

  const requirementLabel = $derived(getRequirementLabel(course.requirement));
  const dueLabel = $derived(getDueLabel(course.dueAt, course.isComplete));
  const durationLabel = $derived(getDurationLabel(course.durationMinutes));
  const authors = $derived(course.authors ?? []);
  const authorNames = $derived(formatAuthorNames(authors));
  const blocked = $derived(!course.isComplete && isRequirementBlocked(course.requirement));

  const DUE_TONE_CLASSES: Record<DueTone, string> = {
    upcoming: 'ui:text-muted-foreground',
    due_soon: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
    overdue: 'ui:border-destructive/30 ui:bg-destructive/10 ui:text-destructive'
  };
</script>

{#if requirementLabel || dueLabel || durationLabel || authorNames || blocked}
  <div class="mt-2 flex flex-col gap-1.5">
    {#if requirementLabel || dueLabel || durationLabel}
      <div class="ui:text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        {#if requirementLabel}
          <span class="inline-flex items-center gap-1">
            <FlagIcon class="size-3.5" />
            {$t(requirementLabel.key, requirementLabel.params)}
          </span>
        {/if}
        {#if durationLabel}
          <span class="inline-flex items-center gap-1">
            <ClockIcon class="size-3.5" />
            {$t(durationLabel.key, durationLabel.params)}
          </span>
        {/if}
        {#if dueLabel}
          <Badge variant="outline" class={cn('gap-1', DUE_TONE_CLASSES[dueLabel.tone])}>
            <CalendarClockIcon class="size-3" />
            {$t(dueLabel.key, dueLabel.params)}
          </Badge>
        {/if}
      </div>
    {/if}

    {#if authorNames}
      <div class="ui:text-muted-foreground flex items-center gap-2 text-xs">
        <div class="flex -space-x-1.5">
          {#each authors.slice(0, 3) as author, index (index)}
            <Avatar.Root class="ui:ring-background size-5 ring-2">
              {#if author.avatarUrl}
                <Avatar.Image src={author.avatarUrl} alt="" />
              {/if}
              <Avatar.Fallback class="text-[10px]">{author.name.charAt(0).toUpperCase()}</Avatar.Fallback>
            </Avatar.Root>
          {/each}
        </div>
        <span class="truncate">{$t('learningPath.learner.authors', { names: authorNames })}</span>
      </div>
    {/if}

    {#if blocked}
      <p class="ui:text-destructive inline-flex items-start gap-1 text-xs">
        <CircleAlertIcon class="mt-0.5 size-3.5 shrink-0" />
        {$t('learningPath.learner.requirement.attempts_exhausted', {
          title: course.requirement.exercise?.title ?? ''
        })}
      </p>
    {/if}
  </div>
{/if}
