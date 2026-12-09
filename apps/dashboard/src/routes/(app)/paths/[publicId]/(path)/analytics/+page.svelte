<script lang="ts">
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import ClockAlertIcon from '@lucide/svelte/icons/clock-alert';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { KpiCard, StatsPanelCard } from '$features/ui';
  import { PathAnalyticsPage } from '$features/analytics';
  import { CourseFunnel, StuckItemsList } from '$features/learning-path';
  import { learningPathApi, pathAnalyticsApi } from '$features/learning-path/api';

  const activePath = $derived(learningPathApi.currentPath);
  const pathId = $derived(activePath?.id);
  const analytics = $derived(pathAnalyticsApi.analytics);

  function handleExportReport() {
    if (!pathId) return;

    void pathAnalyticsApi.exportReport(pathId);
  }

  async function handleRefresh() {
    if (!pathId) return;

    await learningPathApi.refreshPath(page.params.publicId);
    await pathAnalyticsApi.getAnalytics(pathId);
  }

  $effect(() => {
    const activePathId = pathId;
    if (!activePathId) return;

    untrack(() => {
      void pathAnalyticsApi.getAnalytics(activePathId);
    });
  });
</script>

{#if pathId}
  <PathAnalyticsPage {pathId} pathName={activePath?.name ?? ''} onRefresh={handleRefresh}>
    {#if analytics}
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 class="ui:text-foreground text-base font-semibold">{$t('learningPath.analytics.path_section.title')}</h2>
          <p class="ui:text-muted-foreground text-sm">{$t('learningPath.analytics.path_section.subtitle')}</p>
        </div>
        <Button
          variant="outline"
          size="sm"
          loading={pathAnalyticsApi.isExportingReport}
          onclick={handleExportReport}
          testId="path-analytics-export-report"
        >
          <DownloadIcon />
          {$t('learningPath.analytics.export_report')}
        </Button>
      </div>
      <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title={$t('learningPath.analytics.overdue.title')}
          value={analytics.summary.overdueStudents}
          description={$t('learningPath.analytics.overdue.description')}
          icon={ClockAlertIcon}
          accent={analytics.summary.overdueStudents > 0 ? 'warning' : 'primary'}
        />
      </div>
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <StatsPanelCard
          class="lg:col-span-7"
          title={$t('learningPath.analytics.funnel.title')}
          description={$t('learningPath.analytics.funnel.subtitle')}
        >
          {#snippet children()}
            <CourseFunnel funnel={analytics.funnel} enrolled={analytics.summary.enrolled} />
          {/snippet}
        </StatsPanelCard>
        <StatsPanelCard
          class="lg:col-span-5"
          title={$t('learningPath.analytics.stuck.title')}
          description={$t('learningPath.analytics.stuck.subtitle')}
        >
          {#snippet children()}
            <StuckItemsList items={analytics.stuckItems} />
          {/snippet}
        </StatsPanelCard>
      </div>
    {/if}
  </PathAnalyticsPage>
{/if}
