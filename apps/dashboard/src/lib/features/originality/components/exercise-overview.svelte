<script lang="ts">
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import * as Table from '@cio/ui/base/table';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import { formatSimilarityPercent } from '@cio/ui/custom/similarity-score-chip';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { UpgradeBanner, UpgradeLock } from '$features/ui';
  import { originalityApi } from '../api/originality.svelte';
  import { getOriginalityReportPath } from '../utils/routes';
  import OriginalityScoreChip from './originality-score-chip.svelte';
  import ReviewStatusBadge from './review-status-badge.svelte';
  import CollusionClusters from './collusion-clusters.svelte';

  interface Props {
    courseId: string;
    exerciseId: string;
    returnTo: string;
  }

  let { courseId, exerciseId, returnTo }: Props = $props();

  const BUCKET_BAR_CLASS = ['bg-slate-300', 'bg-sky-400', 'bg-amber-400', 'bg-rose-400', 'bg-rose-500'];

  const overview = $derived(originalityApi.overviewExerciseId === exerciseId ? originalityApi.overview : null);
  const isEntitled = $derived(Boolean(overview?.entitlement.entitled));
  const rows = $derived(
    [...(overview?.submissions ?? [])].sort(
      (left, right) => (right.similarityPercent ?? -1) - (left.similarityPercent ?? -1)
    )
  );
  const maxBucket = $derived(Math.max(1, ...(overview?.summary.distribution.map((bucket) => bucket.count) ?? [1])));

  let loadedExerciseId = '';

  $effect(() => {
    const id = exerciseId;
    if (!id || id === loadedExerciseId) return;

    loadedExerciseId = id;
    void loadOverview(id);
  });

  async function loadOverview(id: string) {
    await originalityApi.fetchOverview(courseId, id);
    if (id !== exerciseId) return;

    void originalityApi.pollOverviewUntilSettled(courseId, id);
  }

  $effect(() => {
    return () => originalityApi.stopOverviewPolling();
  });
</script>

{#if !overview}
  <div class="flex flex-col gap-4">
    <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
      {#each [0, 1, 2, 3] as index (index)}
        <Skeleton class="h-20 w-full rounded-lg" />
      {/each}
    </div>
    <Skeleton class="h-64 w-full rounded-lg" />
  </div>
{:else if !isEntitled && overview.submissions.every((row) => !row.checkId)}
  <div class="flex flex-col gap-4">
    <Empty
      title={$t('originality.overview.locked_title')}
      description={$t('originality.overview.locked_description')}
      icon={ShieldCheckIcon}
      variant="page"
    />
    <UpgradeBanner visible>{$t('originality.settings.upgrade')}</UpgradeBanner>
  </div>
{:else}
  <div class="flex flex-col gap-5" data-testid="exercise-originality-overview">
    {#if !overview.enabled}
      <p class="ui:text-muted-foreground text-sm">
        {$t('originality.overview.disabled')}
        <a class="ui:text-primary underline" href="{$currentOrgPath}/settings/originality">
          {$t('originality.exercise.org_settings_link')}
        </a>
      </p>
    {/if}

    <div class="grid grid-cols-2 gap-3 md:grid-cols-4">
      <div class="ui:border-border rounded-lg border p-4">
        <p class="ui:text-muted-foreground text-xs">{$t('originality.overview.checked')}</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {overview.summary.checked}<span class="ui:text-muted-foreground text-base font-normal"
            >/{overview.summary.submissions}</span
          >
        </p>
      </div>
      <div class="ui:border-border rounded-lg border p-4">
        <p class="ui:text-muted-foreground text-xs">{$t('originality.overview.average')}</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {overview.summary.averageSimilarity === null
            ? '—'
            : formatSimilarityPercent(overview.summary.averageSimilarity)}
        </p>
      </div>
      <div class="ui:border-border rounded-lg border p-4">
        <p class="ui:text-muted-foreground text-xs">{$t('originality.overview.high')}</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">
          {rows.filter((row) => (row.similarityPercent ?? 0) >= 50).length}
        </p>
      </div>
      <div class="ui:border-border rounded-lg border p-4">
        <p class="ui:text-muted-foreground text-xs">{$t('originality.overview.flagged')}</p>
        <p class="mt-1 text-2xl font-semibold tabular-nums">{overview.summary.flagged}</p>
      </div>
    </div>

    <div class="ui:border-border rounded-lg border p-4">
      <div class="mb-3 flex items-center justify-between gap-2">
        <h3 class="text-sm font-semibold">{$t('originality.overview.distribution')}</h3>
        <div class="flex items-center gap-2">
          <UpgradeLock locked={!isEntitled} />
          <Button
            variant="outline"
            size="sm"
            disabled={!isEntitled || !overview.entitlement.engineConfigured}
            loading={originalityApi.exerciseRechecking}
            onclick={() => originalityApi.recheckExercise(courseId, exerciseId)}
            testId="exercise-originality-recheck"
          >
            <RefreshCwIcon class="size-4" />
            {$t('originality.overview.recheck_all')}
          </Button>
        </div>
      </div>
      <ul class="flex flex-col gap-2">
        {#each overview.summary.distribution as bucket, index (bucket.label)}
          <li class="grid grid-cols-[4.5rem_1fr_2rem] items-center gap-3 text-sm">
            <span class="ui:text-muted-foreground tabular-nums">{bucket.label}%</span>
            <div class="ui:bg-muted h-2.5 overflow-hidden rounded-full" aria-hidden="true">
              <div
                class="h-full rounded-full {BUCKET_BAR_CLASS[index] ?? 'bg-slate-300'}"
                style="width: {(bucket.count / maxBucket) * 100}%"
              ></div>
            </div>
            <span class="text-right tabular-nums">{bucket.count}</span>
          </li>
        {/each}
      </ul>
    </div>

    <div class="ui:border-border overflow-hidden rounded-lg border">
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head>{$t('originality.overview.student')}</Table.Head>
            <Table.Head>{$t('originality.overview.submitted')}</Table.Head>
            <Table.Head>{$t('originality.overview.similarity')}</Table.Head>
            <Table.Head>{$t('originality.overview.reworded')}</Table.Head>
            <Table.Head>{$t('originality.overview.review')}</Table.Head>
            <Table.Head class="text-right"><span class="sr-only">{$t('originality.overview.open')}</span></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each rows as row (row.submissionId)}
            <Table.Row>
              <Table.Cell class="font-medium">{row.studentName ?? '—'}</Table.Cell>
              <Table.Cell class="ui:text-muted-foreground">
                {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : '—'}
              </Table.Cell>
              <Table.Cell>
                {#if row.status}
                  <OriginalityScoreChip
                    size="sm"
                    status={row.status}
                    percent={row.similarityPercent}
                    flagCount={row.flagCount}
                  />
                {:else}
                  <span class="ui:text-muted-foreground text-sm">{$t('originality.overview.not_checked')}</span>
                {/if}
              </Table.Cell>
              <Table.Cell class="tabular-nums">
                {#if row.status === 'completed' && row.paraphrasePercent !== null}
                  <span class="text-sm text-indigo-700 dark:text-indigo-300">
                    {formatSimilarityPercent(row.paraphrasePercent)}
                  </span>
                {:else}
                  <span class="ui:text-muted-foreground text-sm">—</span>
                {/if}
              </Table.Cell>
              <Table.Cell>
                {#if row.reviewStatus}
                  <ReviewStatusBadge status={row.reviewStatus} />
                {/if}
              </Table.Cell>
              <Table.Cell class="text-right">
                {#if row.checkId}
                  <Button
                    variant="ghost"
                    size="sm"
                    href={getOriginalityReportPath(courseId, row.submissionId, { exerciseId, returnTo })}
                  >
                    {$t('originality.overview.open')}
                    <ArrowUpRightIcon class="size-4" />
                  </Button>
                {/if}
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>

    {#if isEntitled}
      <CollusionClusters {courseId} {exerciseId} {returnTo} />
    {/if}
  </div>
{/if}
