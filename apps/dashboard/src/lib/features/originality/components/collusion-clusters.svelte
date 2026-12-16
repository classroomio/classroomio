<script lang="ts">
  import ArrowUpRightIcon from '@lucide/svelte/icons/arrow-up-right';
  import NetworkIcon from '@lucide/svelte/icons/network';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import { SvelteMap } from 'svelte/reactivity';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { ClusterGraph, type ClusterGraphEdge, type ClusterGraphNode } from '@cio/ui/custom/cluster-graph';
  import { formatSimilarityPercent } from '@cio/ui/custom/similarity-score-chip';
  import { t } from '$lib/utils/functions/translations';
  import { originalityApi } from '../api/originality.svelte';
  import { getOriginalityReportPath } from '../utils/routes';
  import type { ExerciseOriginalityCluster } from '../utils/types';
  import ReviewStatusBadge from './review-status-badge.svelte';

  interface Props {
    courseId: string;
    exerciseId: string;
    returnTo: string;
  }

  let { courseId, exerciseId, returnTo }: Props = $props();

  const activeMemberByCluster = new SvelteMap<string, string>();

  const result = $derived(originalityApi.clustersExerciseId === exerciseId ? originalityApi.clusters : null);
  const clusters = $derived(result?.status === 'ok' ? result.clusters : []);

  function getMemberName(member: ExerciseOriginalityCluster['members'][number]): string {
    return member.studentName ?? $t('originality.clusters.unknown_student');
  }

  function toNodes(cluster: ExerciseOriginalityCluster): ClusterGraphNode[] {
    return cluster.members.map((member) => ({ id: member.submissionId, label: getMemberName(member) }));
  }

  function toEdges(cluster: ExerciseOriginalityCluster): ClusterGraphEdge[] {
    return cluster.edges.map((edge) => ({
      source: edge.sourceSubmissionId,
      target: edge.targetSubmissionId,
      weight: edge.sharedWords,
      label: edge.sharedWords.toLocaleString()
    }));
  }

  function toggleMember(clusterId: string, submissionId: string) {
    if (activeMemberByCluster.get(clusterId) === submissionId) {
      activeMemberByCluster.delete(clusterId);
      return;
    }

    activeMemberByCluster.set(clusterId, submissionId);
  }

  let loadedExerciseId = '';

  $effect(() => {
    const id = exerciseId;
    if (!id || id === loadedExerciseId) return;

    loadedExerciseId = id;
    activeMemberByCluster.clear();
    void originalityApi.fetchClusters(courseId, id);
  });
</script>

<section class="ui:border-border flex flex-col gap-4 rounded-lg border p-4" data-testid="exercise-originality-clusters">
  <div class="flex flex-wrap items-start justify-between gap-2">
    <div class="min-w-0">
      <h3 class="flex items-center gap-2 text-sm font-semibold">
        <NetworkIcon class="size-4" />
        {$t('originality.clusters.heading')}
      </h3>
      <p class="ui:text-muted-foreground mt-1 max-w-2xl text-xs">{$t('originality.clusters.description')}</p>
    </div>
    {#if result}
      <Button
        variant="outline"
        size="sm"
        loading={originalityApi.clustersLoading}
        onclick={() => originalityApi.fetchClusters(courseId, exerciseId)}
      >
        <RefreshCwIcon class="size-4" />
        {$t('originality.clusters.refresh')}
      </Button>
    {/if}
  </div>

  {#if !result}
    <div class="grid gap-3 md:grid-cols-2">
      {#each [0, 1] as index (index)}
        <Skeleton class="h-56 w-full rounded-lg" />
      {/each}
    </div>
  {:else if result.status !== 'ok'}
    <p class="ui:text-muted-foreground text-sm" data-testid="exercise-originality-clusters-status">
      {$t(`originality.clusters.status.${result.status}`)}
    </p>
  {:else if clusters.length === 0}
    <p class="ui:text-muted-foreground text-sm" data-testid="exercise-originality-clusters-empty">
      {$t('originality.clusters.empty')}
    </p>
  {:else}
    <div class="grid gap-3 xl:grid-cols-2">
      {#each clusters as cluster, index (cluster.id)}
        {@const activeId = activeMemberByCluster.get(cluster.id) ?? null}
        <article
          class="ui:border-border flex flex-col gap-3 rounded-lg border p-3 sm:flex-row"
          data-testid="exercise-originality-cluster"
        >
          <div class="flex shrink-0 flex-col items-center gap-1 sm:w-48">
            <ClusterGraph
              nodes={toNodes(cluster)}
              edges={toEdges(cluster)}
              {activeId}
              label={$t('originality.clusters.graph_label', { number: index + 1 })}
              onSelect={(node) => toggleMember(cluster.id, node.id)}
            />
            <span class="ui:text-muted-foreground text-center text-xs">{$t('originality.clusters.edge_hint')}</span>
          </div>
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <div>
              <h4 class="text-sm font-semibold">{$t('originality.clusters.group_title', { number: index + 1 })}</h4>
              <p class="ui:text-muted-foreground text-xs">
                {$t('originality.clusters.group_meta', {
                  count: cluster.size,
                  words: cluster.sharedWords.toLocaleString()
                })}
              </p>
            </div>
            <ul class="flex flex-col gap-1">
              {#each cluster.members as member (member.submissionId)}
                <li
                  class="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm {member.submissionId === activeId
                    ? 'ui:bg-primary/5'
                    : ''}"
                >
                  <div class="flex min-w-0 flex-1 flex-col">
                    <button
                      type="button"
                      class="truncate text-left font-medium"
                      aria-pressed={member.submissionId === activeId}
                      onclick={() => toggleMember(cluster.id, member.submissionId)}
                    >
                      {getMemberName(member)}
                    </button>
                    <span class="ui:text-muted-foreground text-xs tabular-nums">
                      {member.similarityPercent === null ? '—' : formatSimilarityPercent(member.similarityPercent)}
                      {#if member.paraphrasePercent !== null && member.paraphrasePercent > 0}
                        · {$t('originality.clusters.reworded_short', {
                          percent: formatSimilarityPercent(member.paraphrasePercent)
                        })}
                      {/if}
                    </span>
                  </div>
                  {#if member.reviewStatus && member.reviewStatus !== 'unreviewed'}
                    <ReviewStatusBadge status={member.reviewStatus} />
                  {/if}
                  <Button
                    variant="ghost"
                    size="sm"
                    class="shrink-0"
                    href={getOriginalityReportPath(courseId, member.submissionId, { exerciseId, returnTo })}
                    aria-label={$t('originality.clusters.open_report', { student: getMemberName(member) })}
                  >
                    <ArrowUpRightIcon class="size-4" />
                  </Button>
                </li>
              {/each}
            </ul>
          </div>
        </article>
      {/each}
    </div>
  {/if}
</section>
