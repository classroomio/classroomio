<script lang="ts">
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import ClockIcon from '@lucide/svelte/icons/clock';
  import FlagIcon from '@lucide/svelte/icons/flag';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { kbLessonReading } from '../../api';
  import { kbPageCoverUrl, pickDefaultKbPageCover } from '../../utils/kb-page-covers';
  import { displayKbPageTitle } from '../../utils/kb-page-list-utils';
  import { kbVerificationState } from '../../utils/kb-space-utils';
  import { isKbCitationRead } from '../../utils/kb-lesson-reading-utils';
  import type { LessonKbCitation } from '../../utils/types';
  import LessonKbPageIcon from './lesson-kb-page-icon.svelte';

  interface Props {
    citation: LessonKbCitation;
    variant?: 'card' | 'compact' | 'row';
    class?: string;
  }

  let { citation, variant = 'card', class: className = '' }: Props = $props();

  const isRead = $derived(isKbCitationRead(citation));
  const isActive = $derived(kbLessonReading.activeCitationId === citation.id);
  const isRequiredUnread = $derived(citation.isRequired && !isRead);
  const isVerified = $derived(kbVerificationState(citation.kbPageVerifiedUntil).state === 'verified');
  const coverUrl = $derived(
    citation.kbPageCoverImageUrl ?? kbPageCoverUrl(pickDefaultKbPageCover(citation.kbPageId).id, 640)
  );
  const progress = $derived(citation.read?.progress ?? 0);
  const title = $derived(displayKbPageTitle(citation.kbPageTitle));
</script>

<button
  type="button"
  data-testid="lesson-kb-page-card"
  data-citation-id={citation.id}
  class={cn(
    'ui:bg-background ui:focus-visible:ring-ring/50 group relative block w-full overflow-hidden rounded-[10px] border text-left transition-[border-color,box-shadow] outline-none focus-visible:ring-[3px]',
    isRequiredUnread ? 'border-red-300 dark:border-red-500/50' : 'ui:border-border',
    isActive &&
      (isRequiredUnread ? 'border-red-400 shadow-sm dark:border-red-500/70' : 'ui:border-primary/40 shadow-sm'),
    className
  )}
  onmouseenter={() => (kbLessonReading.activeCitationId = citation.id)}
  onmouseleave={() => (kbLessonReading.activeCitationId = null)}
  onfocus={() => (kbLessonReading.activeCitationId = citation.id)}
  onblur={() => (kbLessonReading.activeCitationId = null)}
  onclick={() => kbLessonReading.open(citation.id)}
>
  {#if variant === 'card'}
    <img src={coverUrl} alt="" class="h-11 w-full object-cover" loading="lazy" />
    <LessonKbPageIcon icon={citation.kbPageIcon} class="absolute top-7 left-3" />
    <div class="px-3 pt-5 pb-2.5">
      <p class="text-[13px] leading-snug font-semibold">{title}</p>
      {#if citation.kbPageExcerpt}
        <p class="ui:text-muted-foreground mt-0.5 line-clamp-2 text-xs leading-relaxed">{citation.kbPageExcerpt}</p>
      {/if}
      <div class="ui:text-muted-foreground mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
        {#if citation.isRequired}
          <span
            class="inline-flex h-[18px] items-center gap-1 rounded bg-red-50 px-1.5 font-semibold text-red-600 dark:bg-red-500/10 dark:text-red-400"
          >
            <FlagIcon size={11} class="custom" />
            {$t('kb.reading.required')}
          </span>
        {/if}
        {#if citation.isOutdated}
          <span
            class="inline-flex h-[18px] items-center rounded border border-amber-200 bg-amber-50 px-1.5 text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
          >
            {$t('kb.reading.updated_after_lesson')}
          </span>
        {/if}
        <span class="inline-flex items-center gap-1">
          <ClockIcon size={11} />
          {$t('kb.reading.minutes', { count: citation.kbPageReadingMinutes })}
        </span>
        {#if isVerified}
          <span class="inline-flex items-center gap-1"><BadgeCheckIcon size={11} />{$t('kb.reading.verified')}</span>
        {/if}
      </div>
    </div>
    <div class="ui:text-muted-foreground flex items-center gap-1.5 border-t px-3 py-1.5 text-[11px]">
      {#if isRead}
        <span
          class="inline-flex h-[18px] items-center gap-1 rounded bg-green-50 px-1.5 font-semibold text-green-700 dark:bg-green-500/10 dark:text-green-400"
        >
          <CheckIcon size={11} strokeWidth={3} class="custom" />
          {$t('kb.reading.read')}
        </span>
      {:else if progress > 0}
        <span class="ui:bg-muted h-1 w-16 overflow-hidden rounded-full">
          <span class="ui:bg-primary block h-full rounded-full" style:width="{progress}%"></span>
        </span>
        {$t('kb.reading.percent_read', { percent: progress })}
      {:else}
        {$t('kb.reading.not_opened')}
      {/if}
      <span class="ui:text-primary ml-auto inline-flex items-center gap-0.5 font-medium">
        {isRead ? $t('kb.reading.read_again') : $t('kb.reading.read_action')}
        <ChevronRightIcon size={12} class="custom" />
      </span>
    </div>
  {:else}
    <div class={cn('flex items-center gap-2.5 px-2.5', variant === 'row' ? 'py-2' : 'py-2')}>
      <LessonKbPageIcon icon={citation.kbPageIcon} class="size-[22px] text-xs" />
      <div class="min-w-0 flex-1">
        <p class="truncate text-[12.5px] font-semibold">{title}</p>
        <p class="ui:text-muted-foreground text-[11px]">
          {$t('kb.reading.minutes', { count: citation.kbPageReadingMinutes })}
          {#if isRequiredUnread}
            · <span class="font-semibold text-red-600 dark:text-red-400">{$t('kb.reading.required')}</span>
          {:else if isRead}
            · <span class="text-green-700 dark:text-green-400">{$t('kb.reading.read')}</span>
          {:else if citation.kbPageSpaceName}
            · {citation.kbPageSpaceName}
          {/if}
        </p>
      </div>
      {#if variant === 'row'}
        <ChevronRightIcon size={15} />
      {:else if isRead}
        <span class="grid size-4 place-items-center rounded-full bg-green-600">
          <CheckIcon size={10} strokeWidth={3} class="custom text-white" />
        </span>
      {/if}
    </div>
  {/if}
</button>
