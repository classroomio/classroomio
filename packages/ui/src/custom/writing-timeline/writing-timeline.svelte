<script lang="ts">
  import { cn } from '../../tools';
  import { buildTimelinePaths, createTimelineScale } from './scale';
  import type { WritingTimelinePaste, WritingTimelinePoint } from './types';

  interface Props {
    points: WritingTimelinePoint[];
    pastes?: WritingTimelinePaste[];
    /** Total time shown, usually from the first edit to submitting; defaults to the last point. */
    durationMs?: number;
    /** Accessible name of the chart. */
    label: string;
    /** Text at the top of the y axis, e.g. the final character count. */
    maxLabel?: string;
    startLabel?: string;
    endLabel?: string;
    /** Tooltip of one paste marker. */
    pasteLabel?: (paste: WritingTimelinePaste) => string;
    class?: string;
    testId?: string;
  }

  let {
    points,
    pastes = [],
    durationMs,
    label,
    maxLabel,
    startLabel,
    endLabel,
    pasteLabel,
    class: className,
    testId
  }: Props = $props();

  const FRAME = { width: 600, height: 160, padding: 8 };

  const scale = $derived(createTimelineScale(points, FRAME, durationMs));
  const paths = $derived(buildTimelinePaths(points, scale, FRAME));
  const baseline = FRAME.height - FRAME.padding;
</script>

<figure class={cn('ui:flex ui:flex-col ui:gap-1', className)} data-testid={testId}>
  {#if maxLabel}
    <span class="ui:text-muted-foreground ui:text-xs ui:tabular-nums">{maxLabel}</span>
  {/if}
  <svg
    viewBox="0 0 {FRAME.width} {FRAME.height}"
    preserveAspectRatio="none"
    class="ui:h-32 ui:w-full ui:overflow-visible"
    role="img"
    aria-label={label}
  >
    <line
      x1={FRAME.padding}
      x2={FRAME.width - FRAME.padding}
      y1={baseline}
      y2={baseline}
      class="ui:stroke-border"
      stroke-width="1"
      vector-effect="non-scaling-stroke"
    />
    {#if paths.area}
      <path d={paths.area} class="ui:fill-primary/10" />
      <path
        d={paths.line}
        class="ui:stroke-primary"
        fill="none"
        stroke-width="2"
        stroke-linejoin="round"
        vector-effect="non-scaling-stroke"
      />
    {/if}
    {#each pastes as paste, index (index)}
      {@const pasteX = scale.x(paste.atMs)}
      {@const pasteY = scale.y(scale.charsAt(paste.atMs))}
      <g class={paste.overlapsMatch ? 'ui:text-rose-600' : 'ui:text-indigo-500'} data-paste-marker>
        {#if pasteLabel}
          <title>{pasteLabel(paste)}</title>
        {/if}
        <line
          x1={pasteX}
          x2={pasteX}
          y1={baseline}
          y2={pasteY}
          stroke="currentColor"
          stroke-width="2"
          stroke-dasharray={paste.overlapsMatch ? undefined : '4 3'}
          vector-effect="non-scaling-stroke"
        />
        <rect x={pasteX - 3} y={baseline - 6} width="6" height="6" fill="currentColor" />
      </g>
    {/each}
  </svg>
  {#if startLabel || endLabel}
    <figcaption class="ui:text-muted-foreground ui:flex ui:justify-between ui:text-xs ui:tabular-nums">
      <span>{startLabel}</span>
      <span>{endLabel}</span>
    </figcaption>
  {/if}
</figure>
