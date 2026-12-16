<script lang="ts">
  import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import * as Page from '@cio/ui/base/page';
  import { BackButton } from '@cio/ui';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { originalityApi } from '../api/originality.svelte';
  import ReportViewer from '../components/report-viewer.svelte';
  import { getOriginalityReportPath } from '../utils/routes';

  interface Props {
    courseId: string;
    submissionId: string;
    exerciseId: string | null;
    returnPath: string;
  }

  let { courseId, submissionId, exerciseId, returnPath }: Props = $props();

  const overview = $derived(
    exerciseId && originalityApi.overviewExerciseId === exerciseId ? originalityApi.overview : null
  );
  const orderedSubmissions = $derived(
    [...(overview?.submissions ?? [])].sort(
      (left, right) => (right.similarityPercent ?? -1) - (left.similarityPercent ?? -1)
    )
  );
  const currentIndex = $derived(orderedSubmissions.findIndex((row) => row.submissionId === submissionId));
  const currentRow = $derived(currentIndex >= 0 ? orderedSubmissions[currentIndex] : null);
  const previousRow = $derived(currentIndex > 0 ? orderedSubmissions[currentIndex - 1] : null);
  const nextRow = $derived(
    currentIndex >= 0 && currentIndex < orderedSubmissions.length - 1 ? orderedSubmissions[currentIndex + 1] : null
  );

  function siblingHref(siblingSubmissionId: string): string {
    return getOriginalityReportPath(courseId, siblingSubmissionId, { exerciseId, returnTo: returnPath });
  }

  let loadedExerciseId = '';

  $effect(() => {
    const id = exerciseId;
    if (!id || id === loadedExerciseId || originalityApi.overviewExerciseId === id) return;

    loadedExerciseId = id;
    void originalityApi.fetchOverview(courseId, id);
  });
</script>

<Page.Root class="mx-auto flex w-full max-w-[1680px] px-4">
  <Page.Header class="flex-wrap gap-3">
    <Page.HeaderContent>
      <BackButton
        href={returnPath}
        label={$t('originality.report.back')}
        class="mb-1"
        testId="originality-report-back"
      />
      <Page.Title>{$t('originality.report.title')}</Page.Title>
      <Page.Subtitle>
        {#if currentRow?.studentName}
          {$t('originality.report.subtitle_with_student', { student: currentRow.studentName })}
        {:else}
          {$t('originality.report.subtitle')}
        {/if}
      </Page.Subtitle>
    </Page.HeaderContent>
    {#if orderedSubmissions.length > 1 && currentIndex >= 0}
      <Page.Action>
        <div class="flex items-center gap-2">
          <span class="ui:text-muted-foreground text-sm tabular-nums">
            {$t('originality.report.position', { current: currentIndex + 1, total: orderedSubmissions.length })}
          </span>
          <Button
            variant="secondary"
            size="icon"
            href={previousRow ? siblingHref(previousRow.submissionId) : undefined}
            disabled={!previousRow}
            aria-label={$t('originality.report.previous')}
            title={$t('originality.report.previous')}
          >
            <ChevronLeftIcon class="size-4" />
          </Button>
          <Button
            variant="secondary"
            size="icon"
            href={nextRow ? siblingHref(nextRow.submissionId) : undefined}
            disabled={!nextRow}
            aria-label={$t('originality.report.next')}
            title={$t('originality.report.next')}
          >
            <ChevronRightIcon class="size-4" />
          </Button>
        </div>
      </Page.Action>
    {/if}
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      {#key submissionId}
        <ReportViewer {courseId} {submissionId} />
      {/key}
    {/snippet}
  </Page.Body>
</Page.Root>
