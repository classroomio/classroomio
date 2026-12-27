<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import FlagIcon from '@lucide/svelte/icons/flag';
  import { Button } from '@cio/ui/base/button';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { kbLessonReading } from '../../api';
  import { displayKbPageTitle } from '../../utils/kb-page-list-utils';
  import { getKbRequiredReading, isKbCitationRead, nextUnreadKbCitation } from '../../utils/kb-lesson-reading-utils';
  import type { LessonKbCitation } from '../../utils/types';

  interface Props {
    citations: LessonKbCitation[];
  }

  let { citations }: Props = $props();

  const MAX_STACKED_ICONS = 4;

  const readCount = $derived(citations.filter(isKbCitationRead).length);
  const required = $derived(getKbRequiredReading(citations));
  const totalMinutes = $derived(citations.reduce((sum, citation) => sum + citation.kbPageReadingMinutes, 0));
  const nextCitation = $derived(nextUnreadKbCitation(citations, null));
  const openCitation = $derived(citations.find((citation) => citation.id === kbLessonReading.openCitationId) ?? null);
  const single = $derived(citations.length === 1 ? citations[0] : null);
  const allRead = $derived(readCount === citations.length);

  function segmentClass(citation: LessonKbCitation) {
    if (isKbCitationRead(citation)) return 'bg-green-600';
    if (citation.isRequired) return 'ui:bg-background shadow-[inset_0_0_0_1.5px] shadow-red-400';

    return 'ui:bg-muted-foreground/20';
  }
</script>

<div
  class="ui:bg-muted/40 ui:border-border flex min-h-10 flex-wrap items-center gap-x-2.5 gap-y-1 border-b px-4 py-1.5 text-[12.5px] md:px-6"
  data-testid="lesson-kb-go-deeper-bar"
>
  <BookOpenIcon size={14} />
  <span class="font-semibold">{$t('kb.reading.go_deeper')}</span>

  {#if single}
    <span class="ui:text-muted-foreground" aria-hidden="true">·</span>
    <span aria-hidden="true">{single.kbPageIcon ?? '📄'}</span>
    <span class="min-w-0 truncate font-medium">{displayKbPageTitle(single.kbPageTitle)}</span>
    {#if isKbCitationRead(single)}
      <span
        class="inline-flex h-[18px] items-center gap-1 rounded bg-green-50 px-1.5 text-[11px] font-semibold text-green-700 dark:bg-green-500/10 dark:text-green-400"
      >
        <CheckIcon size={11} strokeWidth={3} class="custom" />
        {$t('kb.reading.read')}
      </span>
    {:else}
      {#if single.isRequired}
        <span
          class="inline-flex h-[18px] items-center gap-1 rounded bg-red-50 px-1.5 text-[11px] font-semibold text-red-600 dark:bg-red-500/10 dark:text-red-400"
        >
          <FlagIcon size={11} class="custom" />
          {$t('kb.reading.required')}
        </span>
      {/if}
      <span class="ui:text-muted-foreground hidden sm:inline">
        {$t('kb.reading.minutes', { count: single.kbPageReadingMinutes })}
      </span>
    {/if}
    <Button
      variant={isKbCitationRead(single) ? 'ghost' : 'outline'}
      size="sm"
      class="ml-auto h-7 text-xs"
      onclick={() => kbLessonReading.open(single.id)}
    >
      <BookOpenIcon size={13} />
      {isKbCitationRead(single) ? $t('kb.reading.read_again') : $t('kb.reading.read_now')}
    </Button>
  {:else}
    <span class="hidden sm:flex" aria-hidden="true">
      {#each citations.slice(0, MAX_STACKED_ICONS) as citation, index (citation.id)}
        <span
          class={cn(
            'ui:bg-background grid size-[22px] place-items-center rounded-md text-xs shadow-[0_0_0_1.5px_var(--muted),0_0_0_2.5px_var(--border)]',
            index > 0 && '-ml-1'
          )}
        >
          {citation.kbPageIcon ?? '📄'}
        </span>
      {/each}
    </span>
    <span class="flex gap-[3px]" aria-hidden="true">
      {#each citations as citation (citation.id)}
        <span class={cn('h-1.5 w-[22px] rounded-full', segmentClass(citation))}></span>
      {/each}
    </span>
    <span class="ui:text-muted-foreground">
      {#if openCitation && !isKbCitationRead(openCitation)}
        {$t('kb.reading.reading_now', {
          title: displayKbPageTitle(openCitation.kbPageTitle),
          percent: openCitation.read?.progress ?? 0
        })}
      {:else if allRead}
        <span class="font-medium text-green-700 dark:text-green-400">
          {$t('kb.reading.read_count', { read: readCount, total: citations.length })}
        </span>
      {:else}
        {$t('kb.reading.read_count', { read: readCount, total: citations.length })}
        {#if required.total > 0}
          · {$t('kb.reading.required_count', { count: required.total })}
        {/if}
        <span class="hidden sm:inline">· {$t('kb.reading.minutes', { count: totalMinutes })}</span>
      {/if}
    </span>
    {#if nextCitation && !openCitation}
      <Button
        variant="outline"
        size="sm"
        class="ml-auto h-7 max-w-full text-xs"
        onclick={() => kbLessonReading.open(nextCitation.id)}
      >
        <BookOpenIcon size={13} />
        <span class="truncate">
          {readCount === 0
            ? $t('kb.reading.start_with', { title: displayKbPageTitle(nextCitation.kbPageTitle) })
            : $t('kb.reading.next_page', { title: displayKbPageTitle(nextCitation.kbPageTitle) })}
        </span>
        <ChevronRightIcon size={12} />
      </Button>
    {/if}
  {/if}
</div>
