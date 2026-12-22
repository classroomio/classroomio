<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { Empty } from '@cio/ui/custom/empty';
  import { Button } from '@cio/ui/base/button';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { kbApi } from '../api';
  import KbPageSearchModal from '../components/kb-page-search-modal.svelte';
  import KbPageEditorPage from './kb-page-editor-page.svelte';
  import KbPagesList from '../components/kb-pages-list.svelte';
  import { parseKbPagesTab } from '../utils/kb-space-utils';
  import { page } from '$app/state';
  import KbPageTemplatesPage from './kb-page-templates-page.svelte';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  export type KbWorkspaceMode = 'workspace' | 'trash' | 'templates';

  interface Props {
    kbPageId?: string | null;
    mode?: KbWorkspaceMode;
  }

  let { kbPageId = null, mode = 'workspace' }: Props = $props();
  let showSearchModal = $state(false);

  function kbPageHref(targetKbPageId: string) {
    return resolve(`${$currentOrgPath}/kb/${targetKbPageId}`, {});
  }

  async function handleCreateKbPage() {
    const kbPage = await kbApi.createOrganizationKbPage(t.get('kb.org.new_page_title'));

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

  async function handlePermanentDelete(kbPageIdToDelete: string) {
    const deleted = await kbApi.permanentDeleteKbPage(kbPageIdToDelete);

    if (deleted) {
      await kbApi.listTrash();
    }
  }

  $effect(() => {
    if (!$profile.id || !$currentOrg.id) {
      return;
    }

    kbApi.listSidebar();
    kbApi.fetchUsage();

    if (mode === 'trash') {
      kbApi.listTrash();
    }
  });

  onMount(() => {
    const params = new URLSearchParams(window.location.search);

    if (params.get('create') === '1') {
      void handleCreateKbPage();
    }

    const openSearch = () => {
      showSearchModal = true;
    };

    window.addEventListener('kb:open-search', openSearch);

    return () => {
      window.removeEventListener('kb:open-search', openSearch);
    };
  });
</script>

<div class="flex h-full min-h-0 w-full overflow-hidden">
  <section class="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
    {#if mode === 'trash'}
      <div class="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div class="border-border border-b px-6 py-4">
          <h1 class="text-lg font-semibold">{$t('kb.trash.title')}</h1>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto p-6">
          {#if kbApi.isLoading}
            <p class="ui:text-muted-foreground text-sm">{$t('kb.editor.loading')}</p>
          {:else if kbApi.trashedKbPages.length === 0}
            <Empty title={$t('kb.trash.title')} description={$t('kb.trash.empty')} icon={Trash2Icon} />
          {:else}
            <ul class="space-y-2">
              {#each kbApi.trashedKbPages as kbPage (kbPage.id)}
                <li class="border-border flex items-center justify-between gap-4 rounded-lg border px-4 py-3">
                  <div class="min-w-0">
                    <p class="truncate font-medium">{displayKbPageTitle(kbPage.title)}</p>
                    <p class="ui:text-muted-foreground text-xs">
                      {new Date(kbPage.deletedAt ?? kbPage.updatedAt).toLocaleString()}
                    </p>
                  </div>
                  <div class="flex shrink-0 items-center gap-2">
                    <Button variant="outline" size="sm" onclick={() => handleRestore(kbPage.id)}>
                      {$t('kb.trash.restore')}
                    </Button>
                    <Button variant="destructive" size="sm" onclick={() => handlePermanentDelete(kbPage.id)}>
                      {$t('kb.trash.delete_forever')}
                    </Button>
                  </div>
                </li>
              {/each}
            </ul>
          {/if}
        </div>
      </div>
    {:else if mode === 'templates'}
      <KbPageTemplatesPage />
    {:else if kbPageId}
      <KbPageEditorPage {kbPageId} />
    {:else}
      <KbPagesList tab={parseKbPagesTab(page.url.searchParams.get('tab'))} />
    {/if}
  </section>
</div>

<KbPageSearchModal bind:open={showSearchModal} {kbPageHref} />
