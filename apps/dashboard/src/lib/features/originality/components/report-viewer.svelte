<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import FileSearchIcon from '@lucide/svelte/icons/file-search';
  import LoaderCircleIcon from '@lucide/svelte/icons/loader-circle';
  import InfoIcon from '@lucide/svelte/icons/info';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import * as Alert from '@cio/ui/base/alert';
  import * as Tabs from '@cio/ui/base/tabs';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import { MatchHighlighter, type MatchHighlight } from '@cio/ui/custom/match-highlighter';
  import { SourceList, sortSourcesByShare, type SourceListItem } from '@cio/ui/custom/source-list';
  import { formatSimilarityPercent, getSimilarityBand } from '@cio/ui/custom/similarity-score-chip';
  import type { TIntegrityReviewStatus } from '@cio/utils/validation/integrity';
  import { t } from '$lib/utils/functions/translations';
  import UpgradeLock from '$features/ui/upgrade-lock.svelte';
  import { originalityApi } from '../api/originality.svelte';
  import {
    areFiltersEqual,
    buildDocumentHighlights,
    buildDocumentMarkers,
    computeCategoryBreakdown,
    computeFilteredScore,
    computeReportedShares,
    getDefaultFilters,
    getHighlightId,
    getMatchLanguages,
    getSafeWebUrl,
    getWebHost,
    getWebStatusNote,
    isCheckInFlight,
    isSpanCounted,
    sumFlagCounts,
    type FlagKind,
    type OriginalityFilters
  } from '../utils/report-utils';
  import type { OriginalityMatch, OriginalityWritingTrace } from '../utils/types';
  import { buildPasteMarkers } from '../utils/writing-process-utils';
  import WritingProcessPanel from './writing-process-panel.svelte';
  import OriginalityScoreChip from './originality-score-chip.svelte';
  import ReportFilters from './report-filters.svelte';
  import CategoryBreakdown from './category-breakdown.svelte';
  import FlagsPanel from './flags-panel.svelte';
  import ReviewPanel from './review-panel.svelte';
  import SourcePane from './source-pane.svelte';
  import ReportSection from './report-section.svelte';

  interface Props {
    courseId: string;
    submissionId: string;
  }

  let { courseId, submissionId }: Props = $props();

  let filterDraft = $state<OriginalityFilters | null>(null);
  let activeMatchId = $state<string | null>(null);
  let activeHighlightId = $state<string | null>(null);
  let activeDocumentId = $state<string | null>(null);
  let documentHighlighter = $state<MatchHighlighter | null>(null);
  let sourceHighlighter = $state<MatchHighlighter | null>(null);
  let showPastes = $state(true);
  const visibleFlags = new SvelteSet<FlagKind>();

  const report = $derived(originalityApi.reportSubmissionId === submissionId ? originalityApi.report : null);
  const check = $derived(report?.check ?? null);
  const documents = $derived(report?.documents ?? []);
  const matches = $derived(report?.matches ?? []);
  const writingTraces = $derived(report?.writingTraces ?? []);
  const canWrite = $derived(Boolean(report?.entitlement.entitled));
  const canRecheck = $derived(canWrite && Boolean(report?.entitlement.engineConfigured));

  const defaultFilters = $derived(getDefaultFilters(documents));
  const filters = $derived(filterDraft ?? defaultFilters);
  const isFiltered = $derived(!areFiltersEqual(filters, defaultFilters));
  const reportedShares = $derived(computeReportedShares(documents, matches));
  const filteredScore = $derived(computeFilteredScore(documents, matches, filters));
  const overallPercent = $derived(isFiltered ? filteredScore.overallPercent : (check?.similarityPercent ?? 0));
  const rewordedPercent = $derived.by(() => {
    if (check?.paraphrasePercent === null || check?.paraphrasePercent === undefined) return null;

    return isFiltered ? filteredScore.paraphrasePercent : check.paraphrasePercent;
  });
  const webStatusNote = $derived(getWebStatusNote(check?.webStatus));
  const languageByDocumentId = $derived(new Map(documents.map((document) => [document.id, document.language])));
  const breakdown = $derived(computeCategoryBreakdown(matches, filters));
  const flagCounts = $derived(
    documents.reduce(
      (totals, document) => {
        const counts = sumFlagCounts(document.flags);

        return {
          hiddenCharacters: totals.hiddenCharacters + counts.hiddenCharacters,
          homoglyphs: totals.homoglyphs + counts.homoglyphs,
          spacing: totals.spacing + counts.spacing
        };
      },
      { hiddenCharacters: 0, homoglyphs: 0, spacing: 0 }
    )
  );

  const sortedMatches = $derived(
    [...matches].sort(
      (left, right) =>
        (reportedShares[right.id] ?? 0) - (reportedShares[left.id] ?? 0) || right.matchedWords - left.matchedWords
    )
  );
  const toneByMatchId = $derived(Object.fromEntries(sortedMatches.map((match, index) => [match.id, index])));
  const matchById = $derived(new Map(matches.map((match) => [match.id, match])));

  const selectedMatchId = $derived(
    activeMatchId && matchById.has(activeMatchId) ? activeMatchId : (sortedMatches[0]?.id ?? null)
  );
  const selectedMatch = $derived(selectedMatchId ? (matchById.get(selectedMatchId) ?? null) : null);
  const selectedDocumentId = $derived(activeDocumentId ?? selectedMatch?.documentId ?? documents[0]?.id ?? null);
  const selectedDocument = $derived(documents.find((document) => document.id === selectedDocumentId) ?? documents[0]);

  const documentHighlights = $derived(
    selectedDocument ? buildDocumentHighlights(selectedDocument.id, matches, toneByMatchId, filters) : []
  );
  const selectedTrace = $derived(
    selectedDocument ? (writingTraces.find((trace) => trace.documentId === selectedDocument.id) ?? null) : null
  );
  const unplacedTraces = $derived(writingTraces.filter((trace) => trace.documentId === null));
  const visibleTraces = $derived<OriginalityWritingTrace[]>(selectedTrace ? [selectedTrace] : unplacedTraces);
  const pasteMarkers = $derived(showPastes && selectedTrace ? buildPasteMarkers(selectedTrace.pasteSpans) : []);
  const documentMarkers = $derived(
    selectedDocument ? [...buildDocumentMarkers(selectedDocument, [...visibleFlags]), ...pasteMarkers] : []
  );

  const selectedSource = $derived(selectedMatchId ? (originalityApi.sources.get(selectedMatchId) ?? null) : null);
  const selectedSourceFailure = $derived(
    selectedMatchId ? (originalityApi.sourceFailures.get(selectedMatchId) ?? null) : null
  );
  const sourceHighlights = $derived.by((): MatchHighlight[] => {
    if (!selectedMatch || !selectedSource) return [];

    return selectedSource.spans.map((span, index) => {
      const checkedSpan = selectedMatch.spans[index];

      return {
        id: getHighlightId(selectedMatch.id, index),
        group: selectedMatch.id,
        start: span.start,
        end: span.end,
        tone: toneByMatchId[selectedMatch.id] ?? 0,
        muted: checkedSpan ? !isSpanCounted(checkedSpan, selectedMatch.id, filters) : false
      };
    });
  });

  const sourceItems = $derived(
    sortSourcesByShare(
      matches.map(
        (match): SourceListItem => ({
          key: match.id,
          tone: toneByMatchId[match.id] ?? 0,
          title: getSourceTitle(match),
          subtitle: getSourceSubtitle(match),
          note: getLanguageNote(match),
          href: match.sourceKind === 'web' ? (getSafeWebUrl(match.web?.url)?.href ?? null) : null,
          percent: isFiltered ? (filteredScore.percentBySource[match.id] ?? 0) : (reportedShares[match.id] ?? 0),
          matchedWords: isFiltered ? (filteredScore.wordsBySource[match.id] ?? 0) : match.matchedWords,
          matchType: match.matchType === 'minor' || match.matchType === 'paraphrase' ? match.matchType : 'identical',
          locked: match.sourceKind !== 'web' && Boolean(match.source && !match.source.canView),
          excluded: filters.excludedSourceKeys.includes(match.id)
        })
      )
    )
  );

  const sourceListLabels = $derived({
    matchTypes: {
      identical: $t('originality.report.match_type.identical'),
      minor: $t('originality.report.match_type.minor'),
      paraphrase: $t('originality.report.match_type.paraphrase')
    },
    locked: $t('originality.report.source.locked_title'),
    exclude: $t('originality.report.sources.exclude'),
    include: $t('originality.report.sources.include'),
    excluded: $t('originality.report.sources.excluded'),
    empty: $t('originality.report.sources.empty'),
    openLink: $t('originality.report.source.web_open'),
    words: (count: number) => $t('originality.report.words', { count })
  });

  const band = $derived(getSimilarityBand(overallPercent));
  const SCORE_TEXT_CLASS: Record<string, string> = {
    none: 'ui:text-muted-foreground',
    low: 'text-sky-700 dark:text-sky-300',
    moderate: 'text-amber-700 dark:text-amber-300',
    high: 'text-rose-700 dark:text-rose-300'
  };

  function getSourceTitle(match: OriginalityMatch): string {
    if (match.sourceKind === 'web') {
      const webUrl = getSafeWebUrl(match.web?.url);

      return match.web?.title || (webUrl ? getWebHost(webUrl) : $t('originality.report.source.web'));
    }
    if (!match.source) return $t('originality.report.source.removed_title');
    if (!match.source.canView) return $t('originality.report.source.other_submission');

    return match.source.studentName ?? $t('originality.report.source.other_submission');
  }

  function getLanguageNote(match: OriginalityMatch): string | null {
    const languages = getMatchLanguages(match, languageByDocumentId.get(match.documentId) ?? null);
    if (!languages) return null;

    return $t('originality.report.translated', languages);
  }

  function getSourceSubtitle(match: OriginalityMatch): string | null {
    if (match.sourceKind === 'web') {
      const webUrl = getSafeWebUrl(match.web?.url);

      return webUrl ? getWebHost(webUrl) : null;
    }
    if (!match.source) return null;

    const sameCourse = match.source.courseId === courseId;
    const place = sameCourse
      ? match.source.exerciseTitle
      : `${match.source.courseTitle ?? ''} · ${match.source.exerciseTitle}`;

    return match.source.submittedAt
      ? $t('originality.report.source.subtitle', {
          place,
          date: new Date(match.source.submittedAt).toLocaleDateString()
        })
      : place;
  }

  async function loadSource(matchId: string) {
    const match = matchById.get(matchId);
    if (!match?.source?.canView) return;

    await originalityApi.fetchSource(courseId, submissionId, matchId);
  }

  async function selectMatch(matchId: string, highlightId: string | null = null) {
    const match = matchById.get(matchId);
    if (!match) return;

    activeMatchId = matchId;
    activeDocumentId = match.documentId;
    activeHighlightId = highlightId ?? getHighlightId(matchId, 0);

    await tick();
    documentHighlighter?.scrollToHighlight(activeHighlightId);
    await loadSource(matchId);
    await tick();
    sourceHighlighter?.scrollToHighlight(activeHighlightId);
  }

  async function handleDocumentHighlight(highlight: MatchHighlight) {
    await selectMatch(highlight.group, highlight.id);
  }

  async function handleSourceHighlight(highlight: MatchHighlight) {
    activeHighlightId = highlight.id;
    await tick();
    documentHighlighter?.scrollToHighlight(highlight.id);
  }

  function toggleSourceExclusion(source: SourceListItem) {
    const excluded = filters.excludedSourceKeys.includes(source.key)
      ? filters.excludedSourceKeys.filter((key) => key !== source.key)
      : [...filters.excludedSourceKeys, source.key];

    filterDraft = { ...filters, excludedSourceKeys: excluded };
  }

  function toggleFlag(kind: FlagKind, visible: boolean) {
    if (visible) {
      visibleFlags.add(kind);
      return;
    }

    visibleFlags.delete(kind);
  }

  function handleReview(status: TIntegrityReviewStatus, note: string | null) {
    return originalityApi.review(courseId, submissionId, { reviewStatus: status, reviewNote: note });
  }

  let loadedSubmissionId = '';

  $effect(() => {
    const id = submissionId;
    if (!id || id === loadedSubmissionId) return;

    loadedSubmissionId = id;
    void loadReport(id);
  });

  async function loadReport(id: string) {
    await originalityApi.fetchReport(courseId, id);
    if (id !== submissionId) return;

    void originalityApi.pollReportUntilSettled(courseId, id);
  }

  $effect(() => {
    const matchId = selectedMatchId;
    if (matchId) untrack(() => loadSource(matchId));
  });

  $effect(() => {
    return () => originalityApi.stopPolling();
  });
</script>

{#if originalityApi.reportLoading && !report}
  <div class="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
    {#each [0, 1, 2] as index (index)}
      <Skeleton class="h-[60vh] w-full rounded-xl" />
    {/each}
  </div>
{:else if !report || !check}
  <Empty
    title={$t('originality.report.empty.title')}
    description={$t('originality.report.empty.description')}
    icon={FileSearchIcon}
    variant="page"
  >
    {#if canRecheck}
      <Button
        onclick={() => originalityApi.recheckSubmission(courseId, submissionId)}
        loading={originalityApi.rechecking}
        testId="originality-run-check"
      >
        {$t('originality.report.run_check')}
      </Button>
    {/if}
  </Empty>
  {#if writingTraces.length > 0}
    {@render writingProcessSection(writingTraces)}
  {/if}
{:else}
  <div class="flex flex-col gap-4" data-testid="originality-report">
    <div class="ui:border-border ui:bg-card flex flex-wrap items-center gap-x-6 gap-y-3 rounded-xl border px-5 py-4">
      <div class="flex items-baseline gap-3">
        {#if check.status === 'completed'}
          <span
            class="text-4xl font-semibold tracking-tight tabular-nums {SCORE_TEXT_CLASS[band]}"
            data-testid="originality-overall-score"
          >
            {formatSimilarityPercent(overallPercent)}
          </span>
          <span class="flex flex-col">
            <span class="text-sm font-medium">{$t('originality.report.similarity')}</span>
            <span class="ui:text-muted-foreground text-xs">
              {isFiltered
                ? $t('originality.report.filtered_score', {
                    score: formatSimilarityPercent(check.similarityPercent ?? 0)
                  })
                : $t('originality.report.score_hint')}
            </span>
          </span>
        {:else}
          <OriginalityScoreChip status={check.status} />
        {/if}
      </div>

      {#if check.status === 'completed' && rewordedPercent !== null}
        <div class="ui:border-border flex items-baseline gap-3 border-l pl-6" data-testid="originality-reworded-score">
          <span class="text-2xl font-semibold tracking-tight text-indigo-700 tabular-nums dark:text-indigo-300">
            {formatSimilarityPercent(rewordedPercent)}
          </span>
          <span class="flex flex-col">
            <span class="text-sm font-medium">{$t('originality.report.reworded')}</span>
            <span class="ui:text-muted-foreground max-w-64 text-xs">{$t('originality.report.reworded_hint')}</span>
          </span>
        </div>
      {/if}

      <div class="ui:text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
        <span>{$t('originality.report.sources_count', { count: matches.length })}</span>
        {#if check.flagCount > 0}
          <span class="text-rose-700 dark:text-rose-300">
            {$t('originality.report.flags_count', { count: check.flagCount })}
          </span>
        {/if}
        {#if check.webStatus === 'ok' && check.webQueries > 0}
          <span class="flex items-center gap-1">
            <GlobeIcon class="size-3.5" />
            {$t('originality.report.web_searches', { count: check.webQueries })}
          </span>
        {/if}
        {#if check.completedAt}
          <span>{$t('originality.report.checked_on', { date: new Date(check.completedAt).toLocaleString() })}</span>
        {/if}
      </div>

      <div class="ml-auto flex items-center gap-2">
        <UpgradeLock locked={!canWrite} />
        <Button
          variant="outline"
          size="sm"
          disabled={!canRecheck || isCheckInFlight(check.status)}
          loading={originalityApi.rechecking}
          onclick={() => originalityApi.recheckSubmission(courseId, submissionId)}
          testId="originality-recheck"
        >
          <RefreshCwIcon class="size-4" />
          {$t('originality.report.recheck')}
        </Button>
      </div>
    </div>

    {#if isCheckInFlight(check.status)}
      <Alert.Root variant="information">
        <LoaderCircleIcon class="animate-spin" />
        <Alert.Title>{$t('originality.report.in_progress_title')}</Alert.Title>
        <Alert.Description>{$t('originality.report.in_progress_description')}</Alert.Description>
      </Alert.Root>
    {:else if check.status === 'failed'}
      <Alert.Root variant="warning">
        <CircleAlertIcon />
        <Alert.Title>{$t('originality.report.failed_title')}</Alert.Title>
        <Alert.Description>{$t('originality.report.failed_description')}</Alert.Description>
      </Alert.Root>
    {:else if check.status === 'skipped'}
      <Alert.Root>
        <InfoIcon />
        <Alert.Title>{$t('originality.report.skipped_title')}</Alert.Title>
        <Alert.Description>
          {$t(`originality.report.skip_reason.${check.skipReason ?? 'disabled'}`)}
        </Alert.Description>
      </Alert.Root>
    {/if}

    {#if check.status === 'completed' && webStatusNote}
      <Alert.Root data-testid="originality-web-status">
        <GlobeIcon />
        <Alert.Description>{$t(`originality.report.web_status.${webStatusNote}`)}</Alert.Description>
      </Alert.Root>
    {/if}

    {#if !canWrite}
      <Alert.Root>
        <InfoIcon />
        <Alert.Description>{$t('originality.report.read_only')}</Alert.Description>
      </Alert.Root>
    {/if}

    <div class="grid items-start gap-4 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_340px]">
      <section class="ui:border-border ui:bg-card flex min-w-0 flex-col overflow-hidden rounded-xl border">
        <header class="ui:border-border flex min-h-14 items-center justify-between gap-3 border-b px-5 py-3">
          <div class="min-w-0">
            <h2 class="text-sm font-semibold">{$t('originality.report.submission_heading')}</h2>
            <p class="ui:text-muted-foreground text-xs">{$t('originality.report.submission_hint')}</p>
          </div>
          {#if documents.length > 1 && selectedDocument}
            <Tabs.Root value={selectedDocument.id} onValueChange={(value) => (activeDocumentId = value)}>
              <Tabs.List>
                {#each documents as document, index (document.id)}
                  <Tabs.Trigger value={document.id}>
                    {document.sourceKind === 'file'
                      ? $t('originality.report.document_file', { number: index + 1 })
                      : $t('originality.report.document_answer', { number: index + 1 })}
                  </Tabs.Trigger>
                {/each}
              </Tabs.List>
            </Tabs.Root>
          {/if}
        </header>
        <div class="h-[calc(100vh-18rem)] min-h-96 overflow-y-auto">
          {#if selectedDocument}
            <MatchHighlighter
              bind:this={documentHighlighter}
              text={selectedDocument.text}
              highlights={documentHighlights}
              markers={documentMarkers}
              activeGroup={selectedMatchId}
              activeId={activeHighlightId}
              idPrefix="originality-document"
              label={$t('originality.report.submission_heading')}
              onSelect={handleDocumentHighlight}
              class="p-5 text-[15px]"
              testId="originality-document-text"
            />
          {:else}
            <p class="ui:text-muted-foreground p-5 text-sm">{$t('originality.report.no_text')}</p>
          {/if}
        </div>
        {#if selectedDocument && selectedDocument.excludedSpans.length > 0}
          <footer class="ui:border-border ui:text-muted-foreground border-t px-5 py-2 text-xs">
            {$t('originality.report.excluded_legend')}
          </footer>
        {/if}
      </section>

      <section class="ui:border-border ui:bg-card flex min-w-0 flex-col overflow-hidden rounded-xl border">
        <header class="ui:border-border flex min-h-14 items-center gap-3 border-b px-5 py-3">
          {#if selectedMatch}
            {@const item = sourceItems.find((source) => source.key === selectedMatch.id)}
            <div class="min-w-0 flex-1">
              <h2 class="truncate text-sm font-semibold">{item?.title}</h2>
              {#if item?.subtitle}
                <p class="ui:text-muted-foreground truncate text-xs">{item.subtitle}</p>
              {/if}
            </div>
            {#if item}
              <span class="text-sm font-semibold tabular-nums">{formatSimilarityPercent(item.percent)}</span>
            {/if}
          {:else}
            <h2 class="text-sm font-semibold">{$t('originality.report.source.heading')}</h2>
          {/if}
        </header>
        <div class="h-[calc(100vh-18rem)] min-h-96 overflow-y-auto">
          <SourcePane
            bind:highlighter={sourceHighlighter}
            match={selectedMatch}
            source={selectedSource}
            failure={selectedSourceFailure}
            loading={originalityApi.sourceLoadingId === selectedMatchId}
            highlights={sourceHighlights}
            {activeHighlightId}
            onSelectHighlight={handleSourceHighlight}
          />
        </div>
      </section>

      <aside
        class="flex min-w-0 flex-col gap-4 lg:col-span-2 xl:col-span-1 xl:h-[calc(100vh-14.5rem)] xl:overflow-y-auto"
      >
        <ReportSection title={$t('originality.report.sources.heading')} testId="originality-sources">
          <SourceList
            sources={sourceItems}
            activeKey={selectedMatchId}
            labels={sourceListLabels}
            onSelect={(source) => selectMatch(source.key)}
            onToggleExclude={toggleSourceExclusion}
          />
        </ReportSection>

        <ReportSection title={$t('originality.report.filters.heading')}>
          <ReportFilters
            {filters}
            {isFiltered}
            onChange={(next) => (filterDraft = next)}
            onReset={() => (filterDraft = null)}
          />
        </ReportSection>

        <ReportSection title={$t('originality.report.categories.heading')}>
          <CategoryBreakdown {breakdown} />
        </ReportSection>

        <ReportSection title={$t('originality.report.flags.heading')} testId="originality-flags">
          <FlagsPanel counts={flagCounts} visibleFlags={[...visibleFlags]} onToggle={toggleFlag} />
        </ReportSection>

        <ReportSection title={$t('originality.review.heading')} testId="originality-review">
          <ReviewPanel
            reviewStatus={check.reviewStatus}
            reviewNote={check.reviewNote}
            reviewedAt={check.reviewedAt}
            canReview={canWrite}
            saving={originalityApi.reviewing}
            onSave={handleReview}
          />
        </ReportSection>
      </aside>
    </div>

    {#if visibleTraces.length > 0}
      {@render writingProcessSection(visibleTraces)}
    {/if}
  </div>
{/if}

{#snippet writingProcessSection(traces: OriginalityWritingTrace[])}
  <ReportSection title={$t('originality.writing_process.heading')} testId="originality-writing-process-section">
    {#each traces as trace (trace.questionId)}
      <WritingProcessPanel
        {trace}
        {showPastes}
        canShowPastes={trace.documentId !== null && trace.documentId === selectedDocument?.id}
        onShowPastesChange={(visible) => (showPastes = visible)}
      />
    {/each}
  </ReportSection>
{/snippet}
