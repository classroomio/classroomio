<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { Button } from '@cio/ui/base/button';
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

<div class="flex h-full min-h-0 flex-col overflow-hidden">
  <div class="flex h-12 shrink-0 items-center justify-end px-3">
    {#if $isOrgAdmin}
      <Button size="sm" onclick={openAddDialog}>
        <PlusIcon size={14} />
        {$t('kb.sources.add.button')}
      </Button>
    {/if}
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto w-full max-w-[656px] px-6 pt-10 pb-24">
      <h1 class="text-[22px] font-semibold tracking-tight">{$t('kb.sources.title')}</h1>
      <p class="ui:text-muted-foreground mt-1.5 text-sm leading-relaxed">{$t('kb.sources.lede')}</p>

      <div class="mt-6 overflow-hidden rounded-lg border">
        {#if !kbSourcesApi.isListLoaded}
          {#each [0, 1] as row (row)}
            <div class="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0">
              <Skeleton class="h-7 w-7 rounded-md" />
              <div class="flex flex-1 flex-col gap-1.5">
                <Skeleton class="h-3.5 w-28" />
                <Skeleton class="h-3 w-56" />
              </div>
            </div>
          {/each}
        {:else}
          {#each kbSourcesApi.sources as source (source.id)}
            <button
              type="button"
              class="hover:ui:bg-muted/60 flex w-full items-center gap-3 border-b px-3.5 py-2.5 text-left last:border-b-0"
              onclick={() => openSource(source)}
            >
              <KbSourceGlyph provider={source.provider} />
              <span class="flex min-w-0 flex-1 flex-col">
                <span class="text-[13px] font-medium">{kbSourceProviderName(source.provider)}</span>
                <span class="ui:text-muted-foreground truncate text-xs">{summary(source)}</span>
              </span>
              <KbSourceStatus {source} />
              <ChevronRightIcon size={14} class="ui:text-muted-foreground shrink-0" />
            </button>
          {:else}
            <div class="flex flex-col items-center gap-2 px-6 py-10 text-center">
              <p class="text-[13px] font-medium">{$t('kb.sources.empty.title')}</p>
              <p class="ui:text-muted-foreground max-w-sm text-xs">{$t('kb.sources.empty.description')}</p>
              {#if $isOrgAdmin}
                <Button size="sm" variant="outline" class="mt-2" onclick={openAddDialog}>
                  <PlusIcon size={14} />
                  {$t('kb.sources.add.button')}
                </Button>
              {/if}
            </div>
          {/each}
        {/if}
      </div>
    </div>
  </div>
</div>

<KbSourceAddDialog bind:open={showAdd} initialSource={pendingSource} onImported={() => kbSourcesApi.loadSources()} />
