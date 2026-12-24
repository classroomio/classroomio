<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import { locale, t } from '$lib/utils/functions/translations';
  import { currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { snackbar } from '$features/ui/snackbar/store';
  import { kbApi } from '../api';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { pickDefaultKbPageEmoji } from '../utils/kb-page-emoji';
  import {
    filterKbPagesForTab,
    groupKbPagesBySpace,
    kbPageAncestorTitles,
    kbReviewReasonText,
    kbShortAge,
    kbSpaceReaderLabelKey,
    type KbPagesTab
  } from '../utils/kb-space-utils';
  import type { KbReviewPage, SidebarKbPageItem } from '../utils/types';

  type KbPagesListRow = Pick<
    SidebarKbPageItem,
    'id' | 'icon' | 'title' | 'parentId' | 'status' | 'spaceId' | 'ownerAvatarUrl' | 'ownerFullname' | 'updatedAt'
  > & { reasons?: KbReviewPage['reasons'] };

  interface Props {
    tab: KbPagesTab;
  }

  let { tab }: Props = $props();
  let isCreating = $state(false);

  const now = new Date();
  const listHref = $derived(resolve(`${$currentOrgPath}/kb`, {}));
  const byId = $derived(new Map(kbApi.sidebarKbPages.map((kbPage) => [kbPage.id, kbPage])));
  const spacePages = $derived(kbApi.sidebarKbPages.filter((kbPage) => kbPage.spaceId));
  const privatePages = $derived(
    kbApi.sidebarKbPages.filter((kbPage) => kbPage.visibility === 'private' && kbPage.ownerId === $profile.id)
  );
  const reviewCount = $derived(kbApi.reviewKbPages.length);
  const draftCount = $derived(spacePages.filter((kbPage) => kbPage.status === 'draft').length);
  const groups = $derived<Array<{ space: (typeof kbApi.spaces)[number]; kbPages: KbPagesListRow[] }>>(
    tab === 'review'
      ? groupKbPagesBySpace(kbApi.reviewKbPages, kbApi.spaces)
      : groupKbPagesBySpace(filterKbPagesForTab(spacePages, tab, now), kbApi.spaces)
  );
  const isLoaded = $derived(tab === 'review' ? kbApi.isReviewLoaded : kbApi.isSidebarLoaded);
  const showPrivate = $derived(tab === 'all' && privatePages.length > 0);
  const isEmpty = $derived(groups.length === 0 && !showPrivate);

  const tabs = $derived([
    { id: 'all' as const, label: $t('kb.pages_list.tabs.all'), count: null, href: listHref },
    {
      id: 'review' as const,
      label: $t('kb.pages_list.tabs.review'),
      count: reviewCount,
      href: `${listHref}?tab=review`
    },
    { id: 'drafts' as const, label: $t('kb.pages_list.tabs.drafts'), count: draftCount, href: `${listHref}?tab=drafts` }
  ]);
  const visibleTabs = $derived(tabs.filter((item) => item.id === 'all' || $isOrgTeamMember));

  const emptyCopy = $derived(
    tab === 'review'
      ? { title: $t('kb.pages_list.empty.review_title'), body: $t('kb.pages_list.empty.review_body') }
      : tab === 'drafts'
        ? { title: $t('kb.pages_list.empty.drafts_title'), body: $t('kb.pages_list.empty.drafts_body') }
        : { title: $t('kb.pages_list.empty.all_title'), body: $t('kb.pages_list.empty.all_body') }
  );

  function handleTabChange(value: string) {
    const nextTab = tabs.find((item) => item.id === value);
    if (!nextTab || nextTab.id === tab) return;

    goto(nextTab.href).catch((error) => {
      console.error('Failed to open Knowledge Base tab:', error);
      snackbar.error('snackbar.something');
    });
  }

  function kbPageHref(kbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${kbPageId}`, {});
  }

  function reviewReason(kbPage: KbPagesListRow) {
    const [reason] = kbPage.reasons ?? [];
    if (!reason) return '';

    const text = kbReviewReasonText(reason, now);

    return $t(text.key, text.values);
  }

  function updatedLabel(kbPage: KbPagesListRow) {
    return kbShortAge(kbPage.updatedAt, now, $locale);
  }

  $effect(() => {
    if ($isOrgTeamMember && !kbApi.isReviewLoaded) {
      void kbApi.listReview();
    }
  });

  async function handleNewPage() {
    isCreating = true;
    const spaceId = $isOrgTeamMember ? (kbApi.spaces[0]?.id ?? null) : null;
    const kbPage = await kbApi.createOrganizationKbPage(t.get('kb.org.new_page_title'), null, spaceId);
    isCreating = false;

    if (kbPage) {
      await goto(kbPageHref(kbPage.id));
    }
  }
</script>

{#snippet row(kbPage: KbPagesListRow)}
  {@const parentPath = kbPageAncestorTitles(kbPage, byId).map(displayKbPageTitle).join(' / ')}
  <a
    href={kbPageHref(kbPage.id)}
    class="ui:hover:bg-muted flex h-10 items-center gap-2.5 border-b pr-4 pl-6 text-[13px]"
  >
    <span class="w-4 shrink-0 text-center leading-none">{kbPage.icon ?? pickDefaultKbPageEmoji(kbPage.id)}</span>
    <span class="shrink-0 font-[450] whitespace-nowrap">{displayKbPageTitle(kbPage.title)}</span>
    {#if parentPath}
      <span class="ui:text-muted-foreground min-w-0 truncate">{parentPath}</span>
    {/if}
    {#if tab === 'review'}
      <span class="ui:text-muted-foreground ml-auto flex max-w-[50%] items-center gap-1.5 truncate">
        <span class="size-1.5 shrink-0 rounded-full bg-amber-500"></span>
        {reviewReason(kbPage)}
      </span>
    {:else}
      <span class="ui:text-muted-foreground ml-auto flex shrink-0 items-center gap-3.5 whitespace-nowrap">
        {#if kbPage.status === 'draft' && kbPage.spaceId}
          <span class="flex items-center gap-1.5">
            <span class="ui:border-muted-foreground size-1.5 rounded-full border-[1.5px]"></span>
            {$t('kb.properties.draft')}
          </span>
        {/if}
        <span title={kbPage.ownerFullname ?? ''}>
          <UserAvatar src={kbPage.ownerAvatarUrl} alt={kbPage.ownerFullname ?? ''} class="size-5" />
        </span>
        <span class="w-14 text-right">{updatedLabel(kbPage)}</span>
      </span>
    {/if}
  </a>
{/snippet}

<div class="min-h-0 flex-1 overflow-y-auto">
  <Page.Root class="gap-0">
    <div class="px-6">
      <Page.Header class="mb-0">
        <Page.HeaderContent>
          <Page.Title>{$t('kb.workspace_page_title')}</Page.Title>
        </Page.HeaderContent>
        <Page.Action>
          <Button loading={isCreating} onclick={handleNewPage}>
            <PlusIcon />
            {$t('kb.sidebar.new_page')}
          </Button>
        </Page.Action>
      </Page.Header>

      <UnderlineTabs.Root value={tab} onValueChange={handleTabChange}>
        <UnderlineTabs.List class="flex gap-2 border-b">
          {#each visibleTabs as item (item.id)}
            <UnderlineTabs.Trigger value={item.id}>
              {item.label}
              {#if item.count !== null}
                <span class="ui:text-muted-foreground ml-1">{item.count}</span>
              {/if}
            </UnderlineTabs.Trigger>
          {/each}
        </UnderlineTabs.List>
      </UnderlineTabs.Root>
    </div>

    {#if !isLoaded}
      {#each [0, 1, 2, 3, 4] as index (index)}
        <div class="flex h-10 items-center gap-2.5 border-b pr-4 pl-6">
          <Skeleton class="size-4 rounded" />
          <Skeleton class="h-3.5 w-56" />
          <Skeleton class="ml-auto h-3.5 w-14" />
        </div>
      {/each}
    {:else if isEmpty}
      <Empty title={emptyCopy.title} description={emptyCopy.body} icon={CheckIcon} class="mt-[12vh]" />
    {:else}
      {#each groups as group (group.space.id)}
        <div class="ui:bg-sidebar flex h-[34px] items-center gap-2 border-b px-4 text-[13px] font-medium">
          <span class="w-4 text-center leading-none">{group.space.icon ?? '📁'}</span>
          {group.space.name}
          <span class="ui:text-muted-foreground font-normal">{group.kbPages.length}</span>
          <span class="ui:text-muted-foreground ml-auto font-normal">
            {$t(kbSpaceReaderLabelKey(group.space.visibility))}
          </span>
        </div>
        {#each group.kbPages as kbPage (kbPage.id)}
          {@render row(kbPage)}
        {/each}
      {/each}

      {#if showPrivate}
        <div class="ui:bg-sidebar flex h-[34px] items-center gap-2 border-b px-4 text-[13px] font-medium">
          <span class="w-4 text-center leading-none">🔒</span>
          {$t('kb.sidebar.sections.private')}
          <span class="ui:text-muted-foreground font-normal">{privatePages.length}</span>
          <span class="ui:text-muted-foreground ml-auto font-normal">{$t('kb.pages_list.private_readers')}</span>
        </div>
        {#each privatePages as kbPage (kbPage.id)}
          {@render row(kbPage)}
        {/each}
      {/if}
    {/if}
  </Page.Root>
</div>
