<script lang="ts">
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import { Button } from '@cio/ui/base/button';
  import { formatSimilarityPercent } from '@cio/ui/custom/similarity-score-chip';
  import { t } from '$lib/utils/functions/translations';
  import { originalityApi } from '../api/originality.svelte';
  import { getOriginalityReportPath } from '../utils/routes';
  import OriginalityScoreChip from './originality-score-chip.svelte';
  import ReviewStatusBadge from './review-status-badge.svelte';

  interface Props {
    courseId: string;
    submissionId: string;
    exerciseId: string;
    returnTo: string;
    class?: string;
  }

  let { courseId, submissionId, exerciseId, returnTo, class: className = '' }: Props = $props();

  const report = $derived(originalityApi.reportSubmissionId === submissionId ? originalityApi.report : null);
  const check = $derived(report?.check ?? null);
  const reportHref = $derived(getOriginalityReportPath(courseId, submissionId, { exerciseId, returnTo }));
  const canStartCheck = $derived(Boolean(report?.entitlement.entitled && report.entitlement.engineConfigured));

  let loadedSubmissionId = '';

  $effect(() => {
    const id = submissionId;
    if (!id || id === loadedSubmissionId) return;

    loadedSubmissionId = id;
    void originalityApi.fetchReport(courseId, id, { silent: true });
  });
</script>

{#if check}
  <div
    class="ui:border-border ui:bg-card flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3 {className}"
    data-testid="originality-summary"
  >
    <div class="flex items-center gap-2">
      <ShieldCheckIcon class="ui:text-muted-foreground size-4" />
      <span class="text-sm font-medium">{$t('originality.summary.heading')}</span>
    </div>
    <OriginalityScoreChip status={check.status} percent={check.similarityPercent} flagCount={check.flagCount} />
    {#if check.status === 'completed' && check.paraphrasePercent !== null && check.paraphrasePercent > 0}
      <span
        class="text-sm text-indigo-700 tabular-nums dark:text-indigo-300"
        data-testid="originality-summary-reworded"
      >
        {$t('originality.summary.reworded', { percent: formatSimilarityPercent(check.paraphrasePercent) })}
      </span>
    {/if}
    {#if check.status === 'completed' && report && report.matches.length > 0}
      <span class="ui:text-muted-foreground text-sm">
        {$t('originality.summary.sources', { count: report.matches.length })}
      </span>
    {/if}
    <ReviewStatusBadge status={check.reviewStatus} />
    <Button variant="outline" size="sm" href={reportHref} class="ml-auto" testId="originality-open-report">
      {$t('originality.summary.open_report')}
      <ArrowUpRightIcon class="size-4" />
    </Button>
  </div>
{:else if report && canStartCheck}
  <div class="ui:border-border flex flex-wrap items-center gap-3 rounded-lg border border-dashed px-4 py-3 {className}">
    <ShieldCheckIcon class="ui:text-muted-foreground size-4" />
    <span class="ui:text-muted-foreground text-sm">{$t('originality.summary.not_checked')}</span>
    <Button
      variant="outline"
      size="sm"
      class="ml-auto"
      loading={originalityApi.rechecking}
      onclick={() => originalityApi.recheckSubmission(courseId, submissionId)}
    >
      {$t('originality.report.run_check')}
    </Button>
  </div>
{/if}
