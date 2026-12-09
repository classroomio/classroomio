<script lang="ts">
  import { Badge } from '@cio/ui/base/badge';
  import { cn } from '@cio/ui/tools';
  import CalendarClockIcon from '@lucide/svelte/icons/calendar-clock';
  import PauseIcon from '@lucide/svelte/icons/pause';
  import { locale, t } from '$lib/utils/functions/translations';
  import { formatDueDate, isPastDue } from '../utils/learner-path-display';

  interface Props {
    isPaused?: boolean;
    nextDueAt?: string | null;
    class?: string;
  }

  let { isPaused = false, nextDueAt = null, class: className = '' }: Props = $props();

  const dueDate = $derived(nextDueAt ? formatDueDate(nextDueAt, $locale ?? 'en') : '');
  const overdue = $derived(isPastDue(nextDueAt));
</script>

{#if isPaused || dueDate}
  <div class={cn('flex flex-wrap items-center gap-2 text-xs', className)}>
    {#if isPaused}
      <Badge variant="outline" class="ui:border-border ui:bg-muted ui:text-muted-foreground gap-1">
        <PauseIcon class="size-3" />
        {$t('learningPath.learner.unavailable')}
      </Badge>
    {/if}
    {#if dueDate}
      <span
        class={cn(
          'inline-flex items-center gap-1',
          overdue ? 'ui:text-destructive font-medium' : 'ui:text-muted-foreground'
        )}
      >
        <CalendarClockIcon class="size-3.5" />
        {overdue
          ? $t('learningPath.learner.overdue_since', { date: dueDate })
          : $t('learningPath.learner.next_due', { date: dueDate })}
      </span>
    {/if}
  </div>
{/if}
