<script lang="ts">
  import BookOpenIcon from '@lucide/svelte/icons/book-open';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import HistoryIcon from '@lucide/svelte/icons/history';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import type { Snippet } from 'svelte';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import type { KbPageBacklink, KbPageCitingLesson, KbPageLessons, KbPageSpaceRef } from '../utils/types';

  interface Props {
    space: KbPageSpaceRef | null;
    readerLabelKey: string;
    isDraft: boolean;
    ownerName: string | null;
    editorName: string | null;
    createdAt: string | null;
    updatedAt: string | null;
    verifiedAt?: string | null;
    verifiedByName?: string | null;
    backlinks: KbPageBacklink[];
    kbPageHref: (kbPageId: string) => string;
    /** Lessons written from the page; null while loading or when lessons don't apply to the page. */
    lessons?: KbPageLessons | null;
    lessonHref?: (lesson: KbPageCitingLesson) => string;
    onCreateLesson?: () => void;
    onViewHistory?: () => void;
    /** Extra sections from other features, such as the page's source. */
    sections?: Snippet;
  }

  let {
    space,
    readerLabelKey,
    isDraft,
    ownerName,
    editorName,
    createdAt,
    updatedAt,
    verifiedAt = null,
    verifiedByName = null,
    backlinks,
    kbPageHref,
    lessons = null,
    lessonHref,
    onCreateLesson,
    onViewHistory,
    sections
  }: Props = $props();

  const someone = $derived($t('kb.details.someone'));
</script>

<aside
  class="ui:border-border/60 ui:bg-background absolute inset-y-0 right-0 z-20 w-[min(300px,100%)] overflow-y-auto border-l py-4 text-[13px] shadow-lg lg:static lg:z-auto lg:w-[300px] lg:shrink-0 lg:shadow-none"
  aria-label={$t('kb.details.heading')}
  data-testid="kb-page-details-panel"
>
  <section class="px-4 pb-4">
    <h4 class="ui:text-muted-foreground mb-2 text-xs font-medium">{$t('kb.details.page')}</h4>
    {#if space}
      <div class="flex min-h-[30px] items-center gap-2">
        <span class="ui:text-muted-foreground w-[92px] shrink-0">{$t('kb.details.space')}</span>
        <span class="flex min-w-0 items-center gap-1.5 truncate">
          {#if space.icon}<span aria-hidden="true">{space.icon}</span>{/if}
          {space.name}
        </span>
      </div>
    {/if}
    <div class="flex min-h-[30px] items-center gap-2">
      <span class="ui:text-muted-foreground w-[92px] shrink-0">{$t('kb.details.who_can_read')}</span>
      <span class="min-w-0 truncate">
        {$t(readerLabelKey)}
        {#if isDraft}
          <span class="ui:text-muted-foreground/70"> · {$t('kb.properties.draft')}</span>
        {:else if space}
          <span class="ui:text-muted-foreground/70"> · {$t('kb.details.from_space')}</span>
        {/if}
      </span>
    </div>
    {#if ownerName}
      <div class="flex min-h-[30px] items-center gap-2">
        <span class="ui:text-muted-foreground w-[92px] shrink-0">{$t('kb.details.owner')}</span>
        <span class="min-w-0 truncate">{ownerName}</span>
      </div>
    {/if}
    {#if updatedAt}
      <div class="flex min-h-[30px] items-center gap-2">
        <span class="ui:text-muted-foreground w-[92px] shrink-0">{$t('kb.details.updated')}</span>
        <span>{calDateDiff(updatedAt)}</span>
      </div>
    {/if}
  </section>

  {@render sections?.()}

  <section class="ui:border-border/60 border-t px-4 py-4" data-testid="kb-page-used-in-lessons">
    <h4 class="ui:text-muted-foreground mb-2 text-xs font-medium">{$t('kb.details.used_in_lessons')}</h4>
    {#if lessons && lessons.lessons.length > 0}
      {#each lessons.lessons as lesson (lesson.citationId)}
        <a
          href={lessonHref?.(lesson)}
          class="ui:hover:bg-accent -mx-1.5 flex items-start gap-2 rounded-md px-1.5 py-[5px]"
          data-testid="kb-page-citing-lesson"
        >
          <BookOpenIcon size={14} class="ui:text-muted-foreground mt-[3px] shrink-0" />
          <span class="flex min-w-0 flex-1 flex-col">
            <span class="truncate">{lesson.lessonTitle}</span>
            <small class="ui:text-muted-foreground truncate text-xs">{lesson.courseTitle}</small>
          </span>
          {#if lesson.isOutdated}
            <span
              class="mt-[7px] size-1.5 shrink-0 rounded-full bg-amber-500"
              title={$t('kb.lessons.outdated_dot')}
              aria-label={$t('kb.lessons.outdated_dot')}
            ></span>
          {/if}
        </a>
      {/each}
    {:else if !lessons || lessons.hiddenLessonCount === 0}
      <p class="ui:text-muted-foreground flex items-center gap-2">
        <BookOpenIcon size={14} class="shrink-0" />
        {$t('kb.details.no_lessons')}
      </p>
    {/if}
    {#if lessons && lessons.hiddenLessonCount > 0}
      <p class="ui:text-muted-foreground mt-1 text-xs">
        {$t('kb.lessons.hidden_count', { count: lessons.hiddenLessonCount })}
      </p>
    {/if}
    {#if onCreateLesson}
      <button
        type="button"
        class="ui:hover:bg-accent -mx-1.5 mt-1 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-md px-1.5 py-[5px] text-left"
        onclick={onCreateLesson}
        data-testid="kb-page-create-lesson"
      >
        <PlusIcon size={14} class="ui:text-muted-foreground" />
        {$t('kb.lessons.create_from_page')}
      </button>
    {/if}
  </section>

  <section class="ui:border-border/60 border-t px-4 py-4" data-testid="kb-page-backlinks">
    <h4 class="ui:text-muted-foreground mb-2 text-xs font-medium">{$t('kb.details.linked_from')}</h4>
    {#if backlinks.length === 0}
      <p class="ui:text-muted-foreground">{$t('kb.details.no_backlinks')}</p>
    {:else}
      {#each backlinks as backlink (backlink.id)}
        <a
          href={kbPageHref(backlink.id)}
          class="ui:hover:bg-accent -mx-1.5 flex items-center gap-2 rounded-md px-1.5 py-[5px]"
        >
          {#if backlink.icon}
            <span class="w-3.5 text-center text-xs leading-none" aria-hidden="true">{backlink.icon}</span>
          {:else}
            <FileTextIcon size={14} class="ui:text-muted-foreground shrink-0" />
          {/if}
          <span class="truncate">{displayKbPageTitle(backlink.title)}</span>
        </a>
      {/each}
    {/if}
  </section>

  <section class="ui:border-border/60 border-t px-4 pt-4">
    <h4 class="ui:text-muted-foreground mb-2 text-xs font-medium">{$t('kb.details.activity')}</h4>
    {#if updatedAt}
      <p class="ui:text-muted-foreground flex min-h-[30px] items-center">
        {$t('kb.details.edited_activity', { name: editorName ?? ownerName ?? someone, time: calDateDiff(updatedAt) })}
      </p>
    {/if}
    {#if verifiedAt}
      <p class="ui:text-muted-foreground flex min-h-[30px] items-center">
        {$t('kb.details.verified_activity', { name: verifiedByName ?? someone, time: calDateDiff(verifiedAt) })}
      </p>
    {/if}
    {#if createdAt}
      <p class="ui:text-muted-foreground flex min-h-[30px] items-center">
        {$t('kb.details.created_activity', { name: ownerName ?? someone, time: calDateDiff(createdAt) })}
      </p>
    {/if}
    {#if onViewHistory}
      <button
        type="button"
        class="ui:hover:bg-accent -mx-1.5 mt-1 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded-md px-1.5 py-[5px] text-left"
        onclick={onViewHistory}
      >
        <HistoryIcon size={14} class="ui:text-muted-foreground" />
        {$t('kb.details.view_history')}
      </button>
    {/if}
  </section>
</aside>
