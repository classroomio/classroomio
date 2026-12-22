<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import XIcon from '@lucide/svelte/icons/x';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import * as Popover from '@cio/ui/base/popover';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi, kbCitationsApi } from '../api';
  import { searchKbPages } from '../utils/kb-page-navigation-utils';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  interface Props {
    courseId: string;
    lessonId: string;
  }

  let { courseId, lessonId }: Props = $props();

  const PICKER_LIMIT = 8;

  let pickerOpen = $state(false);
  let query = $state('');
  let citingId = $state<string | null>(null);

  const citations = $derived(
    kbCitationsApi.lessonCitationsLessonId === lessonId ? (kbCitationsApi.lessonCitations?.citations ?? []) : []
  );
  const citedIds = $derived(new Set(citations.map((citation) => citation.kbPageId)));
  const citablePages = $derived(
    kbApi.sidebarKbPages.filter(
      (kbPage) => kbPage.origin === 'organization' && !kbPage.isTemplate && !citedIds.has(kbPage.id)
    )
  );
  const results = $derived(
    query.trim() ? searchKbPages(citablePages, query, { limit: PICKER_LIMIT }) : citablePages.slice(0, PICKER_LIMIT)
  );

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  async function handleCite(kbPageId: string) {
    citingId = kbPageId;
    const cited = await kbCitationsApi.citePage(courseId, lessonId, kbPageId);
    citingId = null;

    if (!cited) {
      snackbar.error('kb.lessons.cite_error');
      return;
    }

    pickerOpen = false;
    query = '';
  }

  $effect(() => {
    if (pickerOpen && !kbApi.isSidebarLoaded) {
      void kbApi.listSidebar();
    }
  });

  $effect(() => {
    if (courseId && lessonId) {
      void kbCitationsApi.loadLessonCitations(courseId, lessonId);
    }
  });
</script>

<Field.Set data-testid="lesson-kb-sources">
  <Field.Legend>{$t('kb.lessons.sources_title')}</Field.Legend>
  <Field.Description>{$t('kb.lessons.sources_description')}</Field.Description>

  <div class="flex flex-col gap-0.5 text-sm">
    {#each citations as citation (citation.id)}
      <div class="ui:hover:bg-muted/60 group -mx-1.5 flex min-h-8 items-center gap-2 rounded-md px-1.5">
        {#if citation.kbPageIcon}
          <span class="w-4 text-center text-sm leading-none" aria-hidden="true">{citation.kbPageIcon}</span>
        {:else}
          <FileTextIcon size={15} class="ui:text-muted-foreground shrink-0" />
        {/if}
        <a href={kbPageHref(citation.kbPageId)} class="min-w-0 flex-1 truncate hover:underline">
          {displayKbPageTitle(citation.kbPageTitle)}
        </a>
        {#if citation.isOutdated}
          <span class="shrink-0 text-xs text-amber-600 dark:text-amber-500">{$t('kb.lessons.page_changed')}</span>
        {/if}
        <IconButton
          variant="ghost"
          size="icon-xs"
          class="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
          aria-label={$t('kb.lessons.remove_source')}
          tooltip={$t('kb.lessons.remove_source')}
          onclick={() => kbCitationsApi.removeCitation(courseId, lessonId, citation.id)}
        >
          <XIcon size={14} />
        </IconButton>
      </div>
    {:else}
      <p class="ui:text-muted-foreground py-1">{$t('kb.lessons.no_sources')}</p>
    {/each}
    {#if (kbCitationsApi.lessonCitations?.hiddenCount ?? 0) > 0}
      <p class="ui:text-muted-foreground text-xs">
        {$t('kb.lessons.hidden_sources', { count: kbCitationsApi.lessonCitations?.hiddenCount ?? 0 })}
      </p>
    {/if}
  </div>

  <Popover.Root bind:open={pickerOpen}>
    <Popover.Trigger>
      {#snippet child({ props })}
        <Button {...props} variant="outline" size="sm" class="w-fit" data-testid="lesson-kb-cite-button">
          <PlusIcon size={14} />
          {$t('kb.lessons.cite_page')}
        </Button>
      {/snippet}
    </Popover.Trigger>
    <Popover.Content align="start" class="w-80 p-1 text-[13px]">
      <Input
        bind:value={query}
        placeholder={$t('kb.lessons.search_pages')}
        class="mb-1 h-8 text-[13px]"
        data-testid="lesson-kb-cite-search"
      />
      <div class="max-h-64 overflow-y-auto">
        {#each results as kbPage (kbPage.id)}
          <button
            type="button"
            class="ui:hover:bg-muted flex min-h-[30px] w-full items-center gap-2 rounded-[5px] px-2 py-1 text-left disabled:opacity-60"
            disabled={citingId !== null}
            onclick={() => handleCite(kbPage.id)}
          >
            {#if kbPage.icon}
              <span class="w-4 text-center leading-none" aria-hidden="true">{kbPage.icon}</span>
            {:else}
              <FileTextIcon size={14} class="ui:text-muted-foreground shrink-0" />
            {/if}
            <span class="min-w-0 flex-1 truncate">{displayKbPageTitle(kbPage.title)}</span>
            {#if kbPage.spaceName}
              <span class="ui:text-muted-foreground shrink-0 truncate text-xs">{kbPage.spaceName}</span>
            {/if}
          </button>
        {:else}
          <p class="ui:text-muted-foreground px-2 py-1.5">
            {kbApi.isSidebarLoaded ? $t('kb.lessons.no_pages_found') : $t('kb.editor.loading')}
          </p>
        {/each}
      </div>
    </Popover.Content>
  </Popover.Root>
</Field.Set>
