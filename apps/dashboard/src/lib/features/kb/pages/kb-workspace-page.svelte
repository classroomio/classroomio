<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { Empty } from '@cio/ui/custom/empty';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { DeleteModal } from '$features/ui';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { currentOrgId, currentOrgPath } from '$lib/utils/store/org';
  import { profileId } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageEditorPage from './kb-page-editor-page.svelte';
  import KbPagesList from '../components/kb-pages-list.svelte';
  import { parseKbPagesTab } from '../utils/kb-space-utils';
  import { page } from '$app/state';
  import KbPageTemplatesPage from './kb-page-templates-page.svelte';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';
  import { pickDefaultKbPageEmoji } from '../utils/kb-page-emoji';

  export type KbWorkspaceMode = 'workspace' | 'trash' | 'templates';

  interface Props {
    kbPageId?: string | null;
    mode?: KbWorkspaceMode;
  }

  let { kbPageId = null, mode = 'workspace' }: Props = $props();

  let pendingDeleteId = $state<string | null>(null);
  let isDeletingForever = $state(false);

  function kbPageHref(targetKbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${targetKbPageId}`, {});
  }

  async function handleCreateKbPage() {
    const spaceId = kbApi.newKbPageSpaceId(kbPageId);
    const kbPage = await kbApi.createOrganizationKbPage(t.get('kb.org.new_page_title'), null, spaceId);

    if (!kbPage) {
      return;
    }

    await goto(kbPageHref(kbPage.id));
  }

  async function handleRestore(kbPageIdToRestore: string) {
    const restored = await kbApi.restoreKbPage(kbPageIdToRestore);

    if (restored) {
      await kbApi.listTrash();
      await kbApi.listSidebar();
      await goto(kbPageHref(kbPageIdToRestore));
    }
  }

  async function confirmPermanentDelete() {
    if (!pendingDeleteId) return;

    isDeletingForever = true;
    const deleted = await kbApi.permanentDeleteKbPage(pendingDeleteId);
    isDeletingForever = false;
    pendingDeleteId = null;

    if (deleted) {
      await kbApi.listTrash();
    }
  }

  $effect(() => {
    if (!$profileId || !$currentOrgId) {
      return;
    }

    kbApi.ensureSidebar();

    if (mode === 'trash') {
      kbApi.listTrash();
    }
  });

  function handleVisibilityChange() {
    if (document.visibilityState !== 'visible' || mode !== 'trash') return;

    void kbApi.listTrash();
  }

  onMount(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('create') === '1') {
      void handleCreateKbPage();
    }
  });
</script>

<svelte:document onvisibilitychange={handleVisibilityChange} />

<div class="flex h-full min-h-0 w-full overflow-hidden">
  <section class="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    {#if mode === 'trash'}
      <div class="min-h-0 flex-1 overflow-y-auto">
        <Page.Root class="mx-auto w-full max-w-3xl px-6">
          <Page.Header>
            <Page.HeaderContent>
              <Page.Title>{$t('kb.trash.title')}</Page.Title>
              <Page.Subtitle>{$t('kb.trash.empty')}</Page.Subtitle>
            </Page.HeaderContent>
          </Page.Header>

          <Page.Body>
            {#snippet child()}
              {#if kbApi.isLoading && kbApi.trashedKbPages.length === 0}
                <div class="overflow-hidden rounded-lg border">
                  {#each [0, 1, 2] as index (index)}
                    <div class="flex items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0">
                      <div class="flex flex-1 flex-col gap-1.5">
                        <Skeleton class="h-3.5 w-48" />
                        <Skeleton class="h-3 w-28" />
                      </div>
                      <Skeleton class="h-8 w-20" />
                    </div>
                  {/each}
                </div>
              {:else if kbApi.trashedKbPages.length === 0}
                <Empty
                  title={$t('kb.trash.title')}
                  description={$t('kb.trash.empty')}
                  icon={Trash2Icon}
                  variant="page"
                />
              {:else}
                <ul class="overflow-hidden rounded-lg border">
                  {#each kbApi.trashedKbPages as kbPage (kbPage.id)}
                    <li class="flex items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0">
                      <span class="w-4 shrink-0 text-center leading-none">
                        {kbPage.icon ?? pickDefaultKbPageEmoji(kbPage.id)}
                      </span>
                      <div class="flex min-w-0 flex-1 flex-col">
                        <span class="truncate text-[13px] font-medium">{displayKbPageTitle(kbPage.title)}</span>
                        <span class="ui:text-muted-foreground text-xs">
                          {calDateDiff(kbPage.deletedAt ?? kbPage.updatedAt)}
                        </span>
                      </div>
                      <Button variant="outline" size="sm" onclick={() => handleRestore(kbPage.id)}>
                        <RotateCcwIcon />
                        {$t('kb.trash.restore')}
                      </Button>
                      <IconButton
                        size="icon-sm"
                        aria-label={$t('kb.trash.delete_forever')}
                        tooltip={$t('kb.trash.delete_forever')}
                        onclick={() => (pendingDeleteId = kbPage.id)}
                      >
                        <Trash2Icon />
                      </IconButton>
                    </li>
                  {/each}
                </ul>
              {/if}
            {/snippet}
          </Page.Body>
        </Page.Root>
      </div>

      <DeleteModal
        bind:open={() => pendingDeleteId !== null, (isOpen) => !isOpen && (pendingDeleteId = null)}
        isLoading={isDeletingForever}
        title={$t('kb.trash.delete_forever')}
        description={$t('kb.trash.confirm_delete')}
        onDelete={confirmPermanentDelete}
      />
    {:else if mode === 'templates'}
      <KbPageTemplatesPage />
    {:else if kbPageId}
      <KbPageEditorPage {kbPageId} />
    {:else}
      <KbPagesList tab={parseKbPagesTab(page.url.searchParams.get('tab'))} />
    {/if}
  </section>
</div>
