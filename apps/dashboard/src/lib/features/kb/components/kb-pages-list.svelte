<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import { cn } from '@cio/ui/tools';
  import { locale, t } from '$lib/utils/functions/translations';
  import { currentOrgPath, isOrgTeamMember } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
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

  const emptyCopy = $derived(
    tab === 'review'
      ? { title: $t('kb.pages_list.empty.review_title'), body: $t('kb.pages_list.empty.review_body') }
      : tab === 'drafts'
        ? { title: $t('kb.pages_list.empty.drafts_title'), body: $t('kb.pages_list.empty.drafts_body') }
        : { title: $t('kb.pages_list.empty.all_title'), body: $t('kb.pages_list.empty.all_body') }
  );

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

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex h-11 shrink-0 items-center gap-1 border-b pr-3 pl-4">
    <nav class="flex gap-0.5" aria-label={$t('kb.sidebar.all_pages')}>
      {#each tabs as item (item.id)}
        {#if item.id === 'all' || $isOrgTeamMember}
          <a
            href={item.href}
            class={cn(
              'flex h-[26px] items-center rounded-md border border-transparent px-2.5 text-[13px]',
              tab === item.id ? 'ui:bg-muted ui:text-foreground border-border' : 'ui:text-muted-foreground'
            )}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            {item.label}
            {#if item.count !== null}
              <span class="ui:text-muted-foreground ml-1">{item.count}</span>
            {/if}
          </a>
        {/if}
      {/each}
    </nav>
    <span class="flex-1"></span>
    <Button size="sm" class="h-7 gap-1 px-2.5 text-[13px]" loading={isCreating} onclick={handleNewPage}>
      <PlusIcon size={14} />
      {$t('kb.sidebar.new_page')}
    </Button>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto">
    {#if !isLoaded}
      <p class="ui:text-muted-foreground px-6 py-4 text-[13px]">{$t('kb.editor.loading')}</p>
    {:else if isEmpty}
      <div class="ui:text-muted-foreground mx-auto mt-[18vh] max-w-[360px] text-center">
        <CheckIcon size={20} class="mx-auto mb-2" />
        <h3 class="ui:text-foreground mb-1 text-sm font-semibold">{emptyCopy.title}</h3>
        <p class="text-[13px]">{emptyCopy.body}</p>
      </div>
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
  </div>
</div>
