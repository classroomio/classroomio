<script lang="ts">
  import { resolve } from '$app/paths';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import * as Card from '@cio/ui/base/card';
  import { Badge } from '@cio/ui/base/badge';
  import { Search } from '@cio/ui/custom/search';
  import { Empty } from '@cio/ui/custom/empty';
  import { Spinner } from '@cio/ui/base/spinner';
  import { profile } from '$lib/utils/store/user';
  import { currentOrg } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageTemplatesRow from '../components/kb-page-templates-row.svelte';
  import type { KbPageListItem } from '../utils/types';
  import { lessonNoteHref } from '../utils/open-lesson-note';

  interface Props {
    showWorkspaceUsage?: boolean;
    kbPageHref?: (kbPageId: string) => string;
    tagId?: string;
    showTeamTab?: boolean;
    searchValue?: string;
    showSearch?: boolean;
  }

  let {
    showWorkspaceUsage = false,
    kbPageHref,
    tagId,
    showTeamTab = false,
    searchValue = $bindable(''),
    showSearch = true
  }: Props = $props();
  let currentTab = $state<'all' | 'lessons' | 'team'>('all');

  const listScope = $derived.by((): 'mine' | 'team' | 'all' => {
    if (!showTeamTab) {
      return 'mine';
    }

    if (currentTab === 'team') {
      return 'team';
    }

    if (currentTab === 'lessons') {
      return 'mine';
    }

    return 'all';
  });

  const filteredKbPages = $derived.by(() => {
    const originFilter = currentTab === 'lessons' ? 'lesson_capture' : undefined;
    const term = searchValue.trim().toLowerCase();

    return kbApi.kbPages.filter((kbPage) => {
      if (originFilter && kbPage.origin !== originFilter) {
        return false;
      }

      if (!term) {
        return true;
      }

      return kbPage.title.toLowerCase().includes(term) || kbPage.plainText.toLowerCase().includes(term);
    });
  });

  const showTemplatesSection = $derived(showTeamTab || showWorkspaceUsage);

  /** Lesson notes open beside their lesson when no page editor is linked. */
  function cardHref(kbPage: KbPageListItem): string | null {
    if (kbPageHref) return kbPageHref(kbPage.id);

    if (kbPage.origin !== 'lesson_capture' || !kbPage.courseId || !kbPage.lessonId) return null;

    return resolve(lessonNoteHref(kbPage.courseId, kbPage.lessonId), {});
  }

  function formatUpdatedAt(value: string) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    }).format(date);
  }

  $effect(() => {
    if (!$profile.id || !$currentOrg.id) return;

    listScope;
    tagId;

    kbApi.listKbPages({ tagId, scope: listScope });

    if (showWorkspaceUsage) {
      kbApi.fetchUsage();
    }
  });
</script>

{#snippet kbPageCard(kbPage: KbPageListItem)}
  <Card.Root class="ui:hover:bg-muted/40 h-full transition-colors">
    <Card.Header class="gap-2 pb-0">
      <div class="flex items-start justify-between gap-3">
        <Card.Title class="line-clamp-2 text-base leading-snug">{kbPage.title}</Card.Title>
        <span class="ui:text-muted-foreground shrink-0 text-xs">{formatUpdatedAt(kbPage.updatedAt)}</span>
      </div>

      {#if kbPage.ownerId !== $profile.id && kbPage.ownerFullname}
        <Card.Description class="text-xs">
          {$t('kb.list.by_author', { name: kbPage.ownerFullname })}
        </Card.Description>
      {/if}
    </Card.Header>

    <Card.Content class="pt-0">
      <p class="ui:text-muted-foreground line-clamp-4 text-sm leading-relaxed">
        {kbPage.plainText || $t('kb.list.no_content')}
      </p>
    </Card.Content>

    <Card.Footer class="mt-auto flex flex-wrap gap-2 border-t-0 pt-0">
      {#if kbPage.visibility !== 'private' && kbPage.ownerId !== $profile.id}
        <Badge variant="secondary">{$t('kb.list.shared_with_team')}</Badge>
      {/if}

      {#if kbPage.origin === 'lesson_capture' && kbPage.courseTitle}
        <Badge variant="secondary">{kbPage.courseTitle}</Badge>
      {/if}

      {#if kbPage.origin === 'lesson_capture' && kbPage.lessonTitle}
        <Badge variant="outline">{kbPage.lessonTitle}</Badge>
      {/if}

      {#each kbPage.tags ?? [] as tag (tag.id)}
        <Badge variant="outline">
          <span
            class="mr-1 inline-block h-2 w-2 rounded-full border"
            style={`background-color: ${tag.color}`}
            aria-hidden="true"
          ></span>
          {tag.name}
        </Badge>
      {/each}
    </Card.Footer>
  </Card.Root>
{/snippet}

<div class="flex flex-col gap-4">
  {#if showWorkspaceUsage && kbApi.usage?.limit !== null && kbApi.usage}
    <p class="ui:text-muted-foreground text-sm">
      {$t('kb.usage.workspace', {
        used: kbApi.usage.used,
        limit: kbApi.usage.limit
      })}
    </p>
  {/if}

  <div class="ui:border-border flex items-end justify-between gap-3 border-b">
    <UnderlineTabs.Root bind:value={currentTab}>
      <UnderlineTabs.List class="border-b-0">
        <UnderlineTabs.Trigger value="all">{$t('kb.list.tabs.all')}</UnderlineTabs.Trigger>
        {#if showTeamTab}
          <UnderlineTabs.Trigger value="team">{$t('kb.list.tabs.team')}</UnderlineTabs.Trigger>
        {/if}
        <UnderlineTabs.Trigger value="lessons">{$t('kb.list.tabs.from_lessons')}</UnderlineTabs.Trigger>
      </UnderlineTabs.List>
    </UnderlineTabs.Root>

    {#if showSearch}
      <Search class="mb-1" placeholder={$t('kb.list.search')} bind:value={searchValue} />
    {/if}
  </div>

  {#if showTemplatesSection}
    <KbPageTemplatesRow />
  {/if}

  {#if kbApi.isLoading}
    <div class="flex justify-center py-12">
      <Spinner />
    </div>
  {:else if filteredKbPages.length === 0}
    <Empty title={$t('kb.list.empty_title')} description={$t('kb.list.empty_description')} />
  {:else}
    <ul class="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {#each filteredKbPages as kbPage (kbPage.id)}
        {@const href = cardHref(kbPage)}
        <li class="min-h-[180px]">
          {#if href}
            <a {href} class="block h-full" data-testid="kb-note-card-link">
              {@render kbPageCard(kbPage)}
            </a>
          {:else}
            {@render kbPageCard(kbPage)}
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
</div>
