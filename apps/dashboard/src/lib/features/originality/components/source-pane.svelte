<script lang="ts">
  import LockIcon from '@lucide/svelte/icons/lock';
  import FileXIcon from '@lucide/svelte/icons/file-x';
  import MousePointerClickIcon from '@lucide/svelte/icons/mouse-pointer-click';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import { MatchHighlighter, type MatchHighlight } from '@cio/ui/custom/match-highlighter';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { t } from '$lib/utils/functions/translations';
  import type { OriginalityMatch, OriginalitySourceDocument } from '../utils/types';
  import type { OriginalitySourceFailure } from '../api/originality.svelte';
  import { getSafeWebUrl, getWebHost } from '../utils/report-utils';

  interface Props {
    match: OriginalityMatch | null;
    source: OriginalitySourceDocument | null;
    failure: OriginalitySourceFailure | null;
    loading: boolean;
    highlights: MatchHighlight[];
    activeHighlightId: string | null;
    onSelectHighlight: (highlight: MatchHighlight) => void;
    highlighter?: MatchHighlighter | null;
  }

  let {
    match,
    source,
    failure,
    loading,
    highlights,
    activeHighlightId,
    onSelectHighlight,
    highlighter = $bindable(null)
  }: Props = $props();

  const isWeb = $derived(match?.sourceKind === 'web');
  const webUrl = $derived(isWeb ? getSafeWebUrl(match?.web?.url) : null);
  const isLocked = $derived(Boolean(match?.source && !match.source.canView) || failure === 'forbidden');
  const isRemoved = $derived(Boolean(match && !match.source) || failure === 'removed');
</script>

{#if match && isWeb}
  <div
    class="flex h-full flex-col items-center justify-center gap-3 p-8 text-center"
    data-testid="originality-web-source"
  >
    <GlobeIcon class="ui:text-muted-foreground size-5" />
    {#if webUrl}
      <p class="max-w-sm text-sm font-medium break-words">{match.web?.title || getWebHost(webUrl)}</p>
      <a
        href={webUrl.href}
        target="_blank"
        rel="noopener noreferrer"
        class="ui:text-primary inline-flex max-w-full items-center gap-1.5 text-sm break-all underline"
      >
        {getWebHost(webUrl)}
        <ExternalLinkIcon class="size-3.5 shrink-0" />
      </a>
    {:else}
      <p class="text-sm font-medium">{$t('originality.report.source.web')}</p>
    {/if}
    <p class="ui:text-muted-foreground max-w-sm text-sm">{$t('originality.report.source.web_description')}</p>
  </div>
{:else if !match}
  <div class="ui:text-muted-foreground flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm">
    <MousePointerClickIcon class="size-5" />
    {$t('originality.report.source.select')}
  </div>
{:else if isRemoved}
  <div class="ui:text-muted-foreground flex h-full flex-col items-center justify-center gap-2 p-8 text-center text-sm">
    <FileXIcon class="size-5" />
    {$t('originality.report.source.removed')}
  </div>
{:else if isLocked}
  <div class="flex h-full flex-col items-center justify-center gap-2 p-8 text-center">
    <LockIcon class="ui:text-muted-foreground size-5" />
    <p class="text-sm font-medium">{$t('originality.report.source.locked_title')}</p>
    <p class="ui:text-muted-foreground max-w-sm text-sm">
      {$t('originality.report.source.locked_description', { course: match.source?.courseTitle ?? '' })}
    </p>
  </div>
{:else if failure === 'failed'}
  <div class="ui:text-muted-foreground flex h-full items-center justify-center p-8 text-center text-sm">
    {$t('originality.report.source.load_failed')}
  </div>
{:else if loading || !source}
  <div class="flex flex-col gap-3 p-5">
    {#each [0, 1, 2, 3, 4, 5] as index (index)}
      <Skeleton class="h-4 w-full" />
    {/each}
    <Skeleton class="h-4 w-2/3" />
  </div>
{:else}
  <MatchHighlighter
    bind:this={highlighter}
    text={source.text}
    {highlights}
    activeGroup={match.id}
    activeId={activeHighlightId}
    idPrefix="originality-source"
    label={$t('originality.report.source.text_label')}
    onSelect={onSelectHighlight}
    class="p-5 text-[15px]"
    testId="originality-source-text"
  />
{/if}
