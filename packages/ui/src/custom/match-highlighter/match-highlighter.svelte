<script lang="ts">
  import { cn } from '../../tools';
  import { buildTextSegments } from './segments';
  import { getHighlightTone } from './tones';
  import type { MatchHighlight, TextMarker, TextSegment } from './types';

  interface Props {
    text: string;
    highlights?: MatchHighlight[];
    markers?: TextMarker[];
    activeId?: string | null;
    activeGroup?: string | null;
    /** Prefix of the DOM ids given to each passage, unique per highlighter on the page. */
    idPrefix: string;
    /** Accessible name of the text region. */
    label: string;
    onSelect?: (highlight: MatchHighlight) => void;
    class?: string;
    testId?: string;
  }

  let {
    text,
    highlights = [],
    markers = [],
    activeId = null,
    activeGroup = null,
    idPrefix,
    label,
    onSelect,
    class: className,
    testId
  }: Props = $props();

  let container = $state<HTMLElement | null>(null);

  const segments = $derived(buildTextSegments(text, highlights, markers, activeId, activeGroup));

  /**
   * Scrolls the passage with `highlightId` into the middle of the highlighter's scroll area.
   */
  export function scrollToHighlight(highlightId: string) {
    const target = container?.querySelector<HTMLElement>(`[data-highlight-start="${CSS.escape(highlightId)}"]`);
    if (!target) return;

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target.scrollIntoView({ block: 'center', behavior: prefersReducedMotion ? 'auto' : 'smooth' });
  }

  function highlightClass(segment: TextSegment): string {
    const highlight = segment.highlight;
    if (!highlight) return '';

    const tone = getHighlightTone(highlight.tone);
    const isActive = highlight.id === activeId || (activeId === null && highlight.group === activeGroup);

    if (highlight.muted) {
      return cn('ui:underline ui:decoration-2 ui:decoration-dotted ui:underline-offset-4', tone.muted);
    }

    return cn(
      'ui:rounded-[3px] ui:py-0.5 ui:transition-colors ui:box-decoration-clone',
      isActive ? tone.active : tone.fill
    );
  }

  function markerClass(segment: TextSegment): string {
    return cn(
      segment.markers.includes('excluded') && 'ui:text-muted-foreground',
      segment.markers.includes('flag') &&
        'ui:underline ui:decoration-rose-500 ui:decoration-wavy ui:decoration-1 ui:underline-offset-[3px] ui:bg-rose-50 ui:dark:bg-rose-950/60',
      segment.markers.includes('paste') &&
        !segment.markers.includes('paste_match') &&
        'ui:border-b-2 ui:border-dashed ui:border-indigo-500 ui:box-decoration-clone',
      segment.markers.includes('paste_match') &&
        'ui:border-b-2 ui:border-solid ui:border-rose-600 ui:box-decoration-clone'
    );
  }

  function handleKeydown(event: KeyboardEvent, highlight: MatchHighlight) {
    if (event.key !== 'Enter' && event.key !== ' ') return;

    event.preventDefault();
    onSelect?.(highlight);
  }
</script>

<div
  bind:this={container}
  class={cn('ui:text-foreground ui:leading-7 ui:whitespace-pre-wrap ui:break-words', className)}
  role="region"
  aria-label={label}
  data-testid={testId}
>
  {#each segments as segment (segment.start)}
    {#if segment.highlight}
      {@const highlight = segment.highlight}
      <span
        id={segment.isFirstOfHighlight ? `${idPrefix}-${highlight.id}` : undefined}
        class={cn(highlightClass(segment), markerClass(segment), onSelect && 'ui:cursor-pointer')}
        data-highlight-id={highlight.id}
        data-highlight-group={highlight.group}
        data-highlight-start={segment.isFirstOfHighlight ? highlight.id : undefined}
        role={onSelect ? 'button' : undefined}
        tabindex={onSelect && segment.isFirstOfHighlight ? 0 : undefined}
        onclick={onSelect ? () => onSelect(highlight) : undefined}
        onkeydown={onSelect ? (event) => handleKeydown(event, highlight) : undefined}>{segment.text}</span
      >
    {:else if segment.markers.length > 0}
      <span class={markerClass(segment)}>{segment.text}</span>
    {:else}
      {segment.text}
    {/if}
  {/each}
</div>
