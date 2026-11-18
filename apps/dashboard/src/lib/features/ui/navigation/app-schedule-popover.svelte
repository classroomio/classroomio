<script lang="ts">
  import { onDestroy } from 'svelte';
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

  interface Props {
    courseId?: string;
    class?: string;
  }

  let { courseId, class: className = '' }: Props = $props();

  let open = $state(false);
  let hoverTimeout: ReturnType<typeof setTimeout> | null = null;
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

  function isSameCalendarDay(dateString: string | null | undefined): boolean {
    if (!dateString) return false;
    const parsedDate = new Date(dateString);
    if (Number.isNaN(parsedDate.getTime())) return false;

    return (
      parsedDate.getFullYear() === today.getFullYear() &&
      parsedDate.getMonth() === today.getMonth() &&
      parsedDate.getDate() === today.getDate()
    );
  }

  const hasPendingToday = $derived.by(() => {
    if (courseId && courseApi.course && courseApi.course.id === courseId) {
      const items: CourseContentItem[] = courseApi.course.content?.items ?? [];
      const hasItemToday = items.some((item) => {
        return isSameCalendarDay(item.lessonAt) || isSameCalendarDay(item.dueBy);
      });
      if (hasItemToday) return true;

      const metadata = courseApi.course.metadata as Record<string, unknown> | null;
      const certDeadline = metadata?.certificate_deadline;
      if (typeof certDeadline === 'string' && isSameCalendarDay(certDeadline)) {
        return true;
      }
    }
    return false;
  });

  function handleMouseEnter() {
    hoverTimeout = setTimeout(() => {
      open = true;
    }, 180);
  }

  function handleMouseLeave() {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
      hoverTimeout = null;
    }
  }

  onDestroy(() => {
    if (hoverTimeout) {
      clearTimeout(hoverTimeout);
      hoverTimeout = null;
    }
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
          onmouseenter={handleMouseEnter}
          onmouseleave={handleMouseLeave}
          testId="app-schedule-popover-trigger"
        >
          <CalendarDaysIcon class="text-muted-foreground size-3.5" />
          <span>{todayLabel}</span>
          {#if hasPendingToday}
            <span class="ui:bg-primary size-1.5 rounded-full" aria-label={$t('schedule.pending_today')}></span>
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
