<script lang="ts">
  import { currentOrg } from '$lib/utils/store/org';
  import { pluginsApi } from '$features/plugins/api/plugins.svelte';
  import PluginSlotRenderer from '$features/plugins/components/plugin-slot-renderer.svelte';
  import * as Popover from '@cio/ui/base/popover';
  import { Button } from '@cio/ui/base/button';
  import CalendarDaysIcon from '@lucide/svelte/icons/calendar-days';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api/course.svelte';
  import type { CourseContentItem } from '$features/course/utils/types';
  import type { ResolvedContributionItem } from '$features/plugins/utils/types';

  type UrgencyLevel = 'none' | 'upcoming' | 'today' | 'overdue';

  interface Props {
    courseId?: string;
    class?: string;
  }

  let { courseId, class: className = '' }: Props = $props();

  let open = $state(false);
  let listedContributionKey = '';
  let contributions = $state<ResolvedContributionItem[]>([]);

  $effect(() => {
    const orgId = $currentOrg.id;
    const contributionKey = `${orgId}:topbar.schedule`;
    if (!orgId || contributionKey === listedContributionKey) return;

    listedContributionKey = contributionKey;
    void pluginsApi.listOrgContributions(orgId, 'topbar.schedule').then((result) => {
      if ($currentOrg.id === orgId && listedContributionKey === contributionKey) {
        contributions = result;
      }
    });
  });

  const isSchedulePluginActive = $derived.by(() => {
    return contributions.some((contrib) => {
      if (contrib.target !== 'topbar.schedule' || !contrib.artifactUrl) return false;
      const installation = pluginsApi.installations.find((inst) => inst.id === contrib.installationId);
      if (installation && installation.status !== 'active') return false;
      return true;
    });
  });

  const today = new Date();
  const todayLabel = $derived.by(() => {
    return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(today);
  });

  function parseDate(val: string | null | undefined): Date | null {
    if (!val) return null;
    const trimmed = val.trim();
    const withT = trimmed.replace(' ', 'T');
    const isoString = withT.endsWith('Z') || /[+-]\d{2}(:\d{2})?$/.test(withT) ? withT : `${withT}Z`;
    const d = new Date(isoString);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  function isSameCalendarDay(d1: Date, d2: Date): boolean {
    return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate();
  }

  const scheduleUrgency = $derived.by((): UrgencyLevel => {
    const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    const threeDaysFromNow = todayStart + 4 * 24 * 60 * 60 * 1000 - 1;

    let hasToday = false;
    let hasOverdue = false;
    let hasUpcoming = false;

    function checkItem(dueDateStr?: string | null, isComplete?: boolean | null, lessonDateStr?: string | null) {
      if (dueDateStr && !isComplete) {
        const dueDate = parseDate(dueDateStr);
        if (dueDate) {
          const time = dueDate.getTime();
          if (isSameCalendarDay(dueDate, today)) {
            hasToday = true;
          } else if (time < todayStart) {
            hasOverdue = true;
          } else if (time <= threeDaysFromNow) {
            hasUpcoming = true;
          }
        }
      }

      if (lessonDateStr) {
        const lessonDate = parseDate(lessonDateStr);
        if (lessonDate) {
          const time = lessonDate.getTime();
          if (isSameCalendarDay(lessonDate, today)) {
            hasToday = true;
          } else if (time > todayStart && time <= threeDaysFromNow) {
            hasUpcoming = true;
          }
        }
      }
    }

    if (courseId && courseApi.course && courseApi.course.id === courseId) {
      const items: CourseContentItem[] = courseApi.course.content?.items ?? [];
      for (const item of items) {
        checkItem(item.dueBy, item.isComplete, item.lessonAt);
      }

      const metadata = courseApi.course.metadata as Record<string, unknown> | null;
      if (typeof metadata?.certificate_deadline === 'string') {
        checkItem(metadata.certificate_deadline, false, null);
      }
    }

    if (hasOverdue) return 'overdue';
    if (hasToday) return 'today';
    if (hasUpcoming) return 'upcoming';
    return 'none';
  });
</script>

{#if isSchedulePluginActive}
  <Popover.Root bind:open>
    <Popover.Trigger>
      {#snippet child({ props })}
        <Button
          {...props}
          variant="outline"
          size="sm"
          class="ui:border-border ui:text-foreground ui:hover:bg-muted/60 relative h-8 gap-1.5 px-2.5 text-xs font-medium {className}"
          aria-label={$t('schedule.title')}
          testId="app-schedule-popover-trigger"
        >
          <CalendarDaysIcon class="text-muted-foreground size-3.5" />
          <span>{todayLabel}</span>
          {#if scheduleUrgency === 'overdue'}
            <span
              class="size-1.5 animate-pulse rounded-full bg-rose-500 ring-2 ring-rose-500/20"
              aria-label={$t('schedule.urgency_overdue')}
              title={$t('schedule.urgency_overdue')}
            ></span>
          {:else if scheduleUrgency === 'today'}
            <span
              class="size-1.5 rounded-full bg-amber-500 ring-2 ring-amber-500/20"
              aria-label={$t('schedule.urgency_today')}
              title={$t('schedule.urgency_today')}
            ></span>
          {:else if scheduleUrgency === 'upcoming'}
            <span
              class="size-1.5 rounded-full bg-blue-500 ring-2 ring-blue-500/20"
              aria-label={$t('schedule.urgency_upcoming')}
              title={$t('schedule.urgency_upcoming')}
            ></span>
          {/if}
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content
      align="end"
      sideOffset={8}
      class="ui:p-0! ui:border-border ui:bg-background w-[340px] overflow-hidden rounded-xl border shadow-lg"
    >
      <PluginSlotRenderer
        target="topbar.schedule"
        resource={courseId ? { type: 'course', id: courseId } : undefined}
        className="w-full"
      />
    </Popover.Content>
  </Popover.Root>
{/if}
