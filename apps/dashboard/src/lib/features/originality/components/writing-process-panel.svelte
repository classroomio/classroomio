<script lang="ts">
  import { Switch } from '@cio/ui/base/switch';
  import { Label } from '@cio/ui/base/label';
  import { WritingTimeline, type WritingTimelinePaste } from '@cio/ui/custom/writing-timeline';
  import { t } from '$lib/utils/functions/translations';
  import type { OriginalityWritingTrace } from '../utils/types';
  import { describeWritingTrace, splitDuration, type DurationParts } from '../utils/writing-process-utils';

  interface Props {
    trace: OriginalityWritingTrace;
    showPastes: boolean;
    canShowPastes: boolean;
    onShowPastesChange: (visible: boolean) => void;
  }

  let { trace, showPastes, canShowPastes, onShowPastesChange }: Props = $props();

  const summary = $derived(trace.summary);
  const sentence = $derived(describeWritingTrace(summary, trace.pasteSpans));
  const locatedPastes = $derived(trace.pasteSpans.filter((paste) => paste.start !== null && paste.end !== null));
  const hasMatchedPaste = $derived(locatedPastes.some((paste) => paste.overlapsMatch));

  const facts = $derived([
    { key: 'active', value: formatDuration(summary.activeMs) },
    { key: 'elapsed', value: formatDuration(summary.elapsedMs) },
    { key: 'sessions', value: formatNumber(summary.sessionCount) },
    { key: 'typed', value: formatNumber(summary.typedChars) },
    { key: 'pasted', value: formatNumber(summary.pastedChars) },
    { key: 'deleted', value: formatNumber(summary.deletedChars) },
    { key: 'revisions', value: formatNumber(summary.revisionCount) },
    {
      key: 'away',
      value: $t('originality.writing_process.facts.away_value', {
        count: summary.focusLossCount,
        time: formatDuration(summary.focusAwayMs)
      })
    }
  ]);

  function formatNumber(value: number): string {
    return value.toLocaleString();
  }

  function formatDurationParts(parts: DurationParts): string {
    return $t(`originality.writing_process.duration.${parts.unit}`, { count: parts.count });
  }

  function formatDuration(milliseconds: number): string {
    return formatDurationParts(splitDuration(milliseconds));
  }

  function describe(): string {
    if (sentence.kind === 'typed') return $t('originality.writing_process.sentence.typed');
    if (sentence.kind === 'pasted_removed') {
      return $t('originality.writing_process.sentence.pasted_removed', {
        count: sentence.count,
        chars: formatNumber(sentence.chars)
      });
    }

    return $t('originality.writing_process.sentence.pasted', {
      percent: sentence.percent,
      count: sentence.count,
      largest: formatNumber(sentence.largestChars),
      time: formatDurationParts(sentence.beforeSubmit)
    });
  }

  function pasteLabel(paste: WritingTimelinePaste): string {
    const key = paste.overlapsMatch
      ? 'originality.writing_process.paste_tooltip_match'
      : 'originality.writing_process.paste_tooltip';

    return $t(key, { chars: formatNumber(paste.chars), time: formatDuration(paste.atMs) });
  }
</script>

<div class="flex flex-col gap-4" data-testid="originality-writing-process">
  <p class="text-sm font-medium" data-testid="originality-writing-process-sentence">{describe()}</p>

  <WritingTimeline
    points={trace.timeline}
    pastes={trace.pasteSpans}
    durationMs={summary.elapsedMs}
    label={$t('originality.writing_process.chart_label')}
    maxLabel={$t('originality.writing_process.chart_max', {
      count: formatNumber(Math.max(summary.finalChars, ...trace.timeline.map((point) => point.chars)))
    })}
    startLabel={$t('originality.writing_process.chart_start')}
    endLabel={$t('originality.writing_process.chart_end', { time: formatDuration(summary.elapsedMs) })}
    {pasteLabel}
  />

  <dl class="grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
    {#each facts as fact (fact.key)}
      <div class="flex flex-col">
        <dt class="ui:text-muted-foreground text-xs">{$t(`originality.writing_process.facts.${fact.key}`)}</dt>
        <dd class="font-medium tabular-nums">{fact.value}</dd>
      </div>
    {/each}
  </dl>

  {#if canShowPastes && locatedPastes.length > 0}
    <div class="flex flex-wrap items-center gap-x-5 gap-y-2">
      <div class="flex items-center gap-2">
        <Switch
          id="originality-show-pastes"
          checked={showPastes}
          onCheckedChange={onShowPastesChange}
          data-testid="originality-show-pastes"
        />
        <Label for="originality-show-pastes" class="text-sm font-normal">
          {$t('originality.writing_process.show_pastes')}
        </Label>
      </div>
      <span class="ui:text-muted-foreground flex items-center gap-2 text-xs">
        <span class="inline-block w-5 border-b-2 border-dashed border-indigo-500" aria-hidden="true"></span>
        {$t('originality.writing_process.legend_paste')}
      </span>
      {#if hasMatchedPaste}
        <span class="ui:text-muted-foreground flex items-center gap-2 text-xs">
          <span class="inline-block w-5 border-b-2 border-rose-600" aria-hidden="true"></span>
          {$t('originality.writing_process.legend_paste_match')}
        </span>
      {/if}
    </div>
  {/if}

  <p class="ui:text-muted-foreground text-xs">{$t('originality.writing_process.description')}</p>
</div>
