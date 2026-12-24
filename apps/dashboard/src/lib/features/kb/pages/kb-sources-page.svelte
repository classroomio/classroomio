<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import PlugIcon from '@lucide/svelte/icons/plug';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import { Empty } from '@cio/ui/custom/empty';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { kbApi, kbSourcesApi } from '../api';
  import KbSourceAddDialog from '../components/sources/kb-source-add-dialog.svelte';
  import KbSourceGlyph from '../components/sources/kb-source-glyph.svelte';
  import KbSourceStatus from '../components/sources/kb-source-status.svelte';
  import { kbSourceProviderName } from '../utils/kb-source-utils';
  import type { KbSourceDetail, KbSourceListItem } from '../utils/types';

  const POLL_MS = 2000;

  let showAdd = $state(false);
  let pendingSource = $state<KbSourceDetail | null>(null);
  let loadedOrgId = '';
  let pollTimer: ReturnType<typeof setTimeout> | null = null;

  $effect(() => {
    const orgId = $currentOrg.id;
    if (!orgId || orgId === loadedOrgId) return;

    loadedOrgId = orgId;
    if (!kbApi.isSidebarLoaded) void kbApi.listSidebar();
    kbSourcesApi.isListLoaded = false;
    kbSourcesApi.loadSources();
  });

  $effect(() => {
    const hasActiveRun = kbSourcesApi.sources.some((source) => source.activeRun);
    if (!hasActiveRun) return;

    pollTimer = setTimeout(() => kbSourcesApi.loadSources(), POLL_MS);

    return () => {
      if (pollTimer) clearTimeout(pollTimer);
    };
  });

  onDestroy(() => {
    if (pollTimer) clearTimeout(pollTimer);
  });

  function summary(source: KbSourceListItem) {
    const into = source.syncedContainerNames.join(', ');

    return into
      ? $t('kb.sources.list.summary', { account: source.accountName, count: source.pageCount, into })
      : source.accountName;
  }

  async function openSource(source: KbSourceListItem) {
    if (source.status === 'connected' && !source.activeRun && $isOrgAdmin) {
      await kbSourcesApi.loadSource(source.id);
      pendingSource = kbSourcesApi.source;
      showAdd = true;
      return;
    }

    goto(resolve(`${$currentOrgPath}/kb/sources/${source.id}`, {}));
  }

  function openAddDialog() {
    pendingSource = null;
    showAdd = true;
  }
</script>

<div class="h-full min-h-0 overflow-y-auto">
  <Page.Root class="mx-auto w-full max-w-3xl px-6">
    <Page.Header>
      <Page.HeaderContent>
        <Page.Title>{$t('kb.sources.title')}</Page.Title>
        <Page.Subtitle>{$t('kb.sources.lede')}</Page.Subtitle>
      </Page.HeaderContent>
      {#if $isOrgAdmin}
        <Page.Action>
          <Button onclick={openAddDialog}>
            <PlusIcon />
            {$t('kb.sources.add.button')}
          </Button>
        </Page.Action>
      {/if}
    </Page.Header>

    <Page.Body>
      {#snippet child()}
        {#if !kbSourcesApi.isListLoaded}
          <div class="overflow-hidden rounded-lg border">
            {#each [0, 1] as row (row)}
              <div class="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
                <Skeleton class="h-7 w-7 rounded-md" />
                <div class="flex flex-1 flex-col gap-1.5">
                  <Skeleton class="h-3.5 w-28" />
                  <Skeleton class="h-3 w-56" />
                </div>
              </div>
            {/each}
          </div>
        {:else if kbSourcesApi.sources.length === 0}
          <Empty
            title={$t('kb.sources.empty.title')}
            description={$t('kb.sources.empty.description')}
            icon={PlugIcon}
            variant="page"
          >
            {#if $isOrgAdmin}
              <Button variant="outline" onclick={openAddDialog}>
                <PlusIcon />
                {$t('kb.sources.add.button')}
              </Button>
            {/if}
          </Empty>
        {:else}
          <div class="overflow-hidden rounded-lg border">
            {#each kbSourcesApi.sources as source (source.id)}
              <button
                type="button"
                class="ui:hover:bg-muted/60 flex w-full items-center gap-3 border-b px-3.5 py-2.5 text-left last:border-b-0"
                onclick={() => openSource(source)}
              >
                <KbSourceGlyph provider={source.provider} />
                <span class="flex min-w-0 flex-1 flex-col">
                  <span class="text-[13px] font-medium">{kbSourceProviderName(source.provider)}</span>
                  <span class="ui:text-muted-foreground truncate text-xs">{summary(source)}</span>
                </span>
                <KbSourceStatus {source} />
                <ChevronRightIcon size={14} class="shrink-0" />
              </button>
            {/each}
          </div>
        {/if}
      {/snippet}
    </Page.Body>
  </Page.Root>
</div>

<KbSourceAddDialog bind:open={showAdd} initialSource={pendingSource} onImported={() => kbSourcesApi.loadSources()} />
