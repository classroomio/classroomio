<script lang="ts">
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import * as Collapsible from '@cio/ui/base/collapsible';
  import { Button } from '@cio/ui/base/button';
  import { MatchHighlighter, type MatchHighlight } from '@cio/ui/custom/match-highlighter';
  import { SourceList, type SourceListItem } from '@cio/ui/custom/source-list';
  import { t } from '$lib/utils/functions/translations';
  import { originalityApi } from '../api/originality.svelte';
  import { countWords, countWordsInRanges, getHighlightId } from '../utils/report-utils';
  import type { StudentOriginalitySource } from '../utils/types';
  import OriginalityScoreChip from './originality-score-chip.svelte';

  interface Props {
    courseId: string;
    exerciseId: string;
    submissionId: string;
    class?: string;
  }

  let { courseId, exerciseId, submissionId, class: className = '' }: Props = $props();

  let detailsOpen = $state(false);
  let activeSourceKey = $state<string | null>(null);

  const report = $derived(originalityApi.studentReports.get(submissionId) ?? null);
  const check = $derived(report?.check ?? null);
  const isFullReport = $derived(report?.visibility === 'full_report' && check?.status === 'completed');
  const totalWords = $derived((report?.documents ?? []).reduce((sum, document) => sum + countWords(document.text), 0));
  const toneByKey = $derived(Object.fromEntries((report?.sources ?? []).map((source, index) => [source.key, index])));

  const sourceItems = $derived(
    (report?.sources ?? []).map(
      (source): SourceListItem => ({
        key: source.key,
        tone: toneByKey[source.key] ?? 0,
        title: getSourceTitle(source),
        subtitle: source.kind === 'web' ? source.url : null,
        percent: getSourceShare(source.key),
        matchedWords: source.matchedWords
      })
    )
  );

  const sourceListLabels = $derived({
    matchTypes: {
      identical: $t('originality.report.match_type.identical'),
      minor: $t('originality.report.match_type.minor'),
      paraphrase: $t('originality.report.match_type.paraphrase')
    },
    locked: '',
    exclude: '',
    include: '',
    excluded: '',
    empty: $t('originality.student.no_sources'),
    words: (count: number) => $t('originality.report.words', { count })
  });

  function getSourceTitle(source: StudentOriginalitySource): string {
    if (source.kind === 'web') return source.title ?? $t('originality.student.source.web');

    return $t(`originality.student.source.${source.kind}`);
  }

  function getSourceShare(sourceKey: string): number {
    if (!report || totalWords === 0) return 0;

    const words = report.documents.reduce((sum, document) => {
      const ranges = document.spans
        .filter((span) => span.sourceKey === sourceKey)
        .map((span): [number, number] => [span.start, span.end]);

      return sum + countWordsInRanges(document.text, ranges);
    }, 0);

    return Math.round((words / totalWords) * 1000) / 10;
  }

  function documentHighlights(spans: Array<{ start: number; end: number; sourceKey: string }>): MatchHighlight[] {
    return spans.map((span, index) => ({
      id: getHighlightId(span.sourceKey, index),
      group: span.sourceKey,
      start: span.start,
      end: span.end,
      tone: toneByKey[span.sourceKey] ?? 0
    }));
  }

  let loadedSubmissionId = '';

  $effect(() => {
    const id = submissionId;
    if (!id || id === loadedSubmissionId) return;

    loadedSubmissionId = id;
    void loadStudentReport(id);
  });

  async function loadStudentReport(id: string) {
    await originalityApi.fetchStudentReport(courseId, exerciseId, id);
    if (id !== submissionId) return;

    void originalityApi.pollStudentReportUntilSettled(courseId, exerciseId, id);
  }

  $effect(() => {
    return () => originalityApi.stopStudentPolling();
  });
</script>

{#if report && check && report.visibility !== 'hidden'}
  <div class="ui:border-border ui:bg-card rounded-lg border {className}" data-testid="student-originality-card">
    <div class="flex flex-wrap items-center gap-3 px-4 py-3">
      <ShieldCheckIcon class="ui:text-muted-foreground size-4" />
      <span class="text-sm font-medium">{$t('originality.student.heading')}</span>
      <OriginalityScoreChip
        status={check.status}
        percent={check.similarityPercent}
        testId="student-originality-score"
      />
      {#if isFullReport}
        <Button
          variant="ghost"
          size="sm"
          class="ml-auto"
          onclick={() => (detailsOpen = !detailsOpen)}
          aria-expanded={detailsOpen}
        >
          {detailsOpen ? $t('originality.student.hide_details') : $t('originality.student.show_details')}
          <ChevronDownIcon class="size-4 transition-transform {detailsOpen ? 'rotate-180' : ''}" />
        </Button>
      {/if}
    </div>
    <p class="ui:text-muted-foreground px-4 pb-3 text-sm">{$t('originality.student.explainer')}</p>

    {#if isFullReport}
      <Collapsible.Root open={detailsOpen}>
        <Collapsible.Content>
          <div class="ui:border-border grid gap-4 border-t p-4 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div class="flex flex-col gap-4">
              {#each report.documents as document (document.id)}
                <MatchHighlighter
                  text={document.text}
                  highlights={documentHighlights(document.spans)}
                  activeGroup={activeSourceKey}
                  idPrefix="student-originality-{document.id}"
                  label={$t('originality.student.your_text')}
                  class="ui:border-border max-h-[28rem] overflow-y-auto rounded-md border p-4 text-sm"
                />
              {/each}
            </div>
            <SourceList
              sources={sourceItems}
              activeKey={activeSourceKey}
              labels={sourceListLabels}
              onSelect={(source) => (activeSourceKey = activeSourceKey === source.key ? null : source.key)}
            />
          </div>
        </Collapsible.Content>
      </Collapsible.Root>
    {/if}
  </div>
{/if}
