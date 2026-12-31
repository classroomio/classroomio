<script lang="ts">
  import { onDestroy, onMount } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { Empty } from '@cio/ui/custom/empty';
  import { InputField } from '@cio/ui/custom/input-field';
  import { FileTypeBadge } from '@cio/ui/custom/upload-file-card';
  import { mediaApi } from '$features/media/api';
  import { formatBytes, getAssetDisplayName } from '$features/media/utils';
  import type { OrganizationAsset } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';

  interface Props {
    onSelect: (asset: OrganizationAsset) => void;
  }

  let { onSelect }: Props = $props();

  const PAGE_SIZE = 20;
  const KEY = 'course.navItem.lessons.materials.blocks.html';

  const search = new DebouncedSearch({
    onApply: (term) => void loadLibrary(1, term)
  });

  let isLoading = $state(false);
  let isInitialLoading = $state(true);
  let assets = $state<OrganizationAsset[]>([]);
  let page = $state(1);
  let totalPages = $state(1);
  let libraryRequestId = 0;
  let loadedSearch = '';
  let failedSearch = $state<string | null>(null);

  async function loadLibrary(targetPage = 1, term = loadedSearch) {
    const requestId = ++libraryRequestId;
    isLoading = true;

    try {
      const loaded = await mediaApi.listAssets(
        { kind: 'html', status: 'active', limit: PAGE_SIZE, page: targetPage, search: term || undefined },
        { abortPrevious: true }
      );
      if (requestId !== libraryRequestId) return;

      if (!loaded) {
        failedSearch = term;
        return;
      }

      failedSearch = null;
      loadedSearch = term;
      page = targetPage;
      assets = mediaApi.assets.filter((asset) => asset.kind === 'html' && (asset.status ?? 'active') !== 'archived');
      totalPages = mediaApi.pagination?.totalPages ?? 1;
    } finally {
      if (requestId === libraryRequestId) {
        isLoading = false;
        isInitialLoading = false;
      }
    }
  }

  onMount(() => {
    void loadLibrary();
  });

  onDestroy(() => {
    search.destroy();
  });
</script>

<div class="min-w-0 space-y-3">
  <InputField
    label={$t(`${KEY}.library_search`)}
    value={search.draft}
    onInput={(event) => search.input(event.currentTarget.value)}
    onKeyDown={(event) => {
      if (event.key === 'Enter') search.flush();
    }}
    placeholder={$t(`${KEY}.library_search`)}
  />

  {#if failedSearch !== null}
    <div class="flex items-center gap-2">
      <p class="ui:text-destructive text-sm">{$t('sidebar_switcher.load_failed')}</p>
      <Button variant="outline" size="sm" onclick={() => loadLibrary(1, failedSearch ?? '')}>
        {$t('media_manager.upload.status.retry')}
      </Button>
    </div>
  {/if}

  {#if isInitialLoading}
    <Empty description={$t(`${KEY}.library_search`)} icon={Spinner} class="max-h-40 py-6" />
  {:else if assets.length === 0}
    <p class="ui:text-muted-foreground text-sm">{$t(`${KEY}.library_empty`)}</p>
  {:else}
    <div
      class="max-h-[320px] space-y-2 overflow-x-hidden overflow-y-auto transition-opacity"
      class:opacity-60={isLoading}
    >
      {#each assets as asset (asset.id)}
        {@const displayName = getAssetDisplayName(asset)}
        <button
          type="button"
          class="hover:bg-muted flex w-full cursor-pointer items-center gap-3 rounded-lg border p-3 text-left"
          data-testid="html-library-item"
          onclick={() => onSelect(asset)}
        >
          <FileTypeBadge name={displayName} />
          <p class="min-w-0 flex-1 truncate text-sm font-medium">{displayName}</p>
          <span class="ui:text-muted-foreground shrink-0 text-sm">{formatBytes(asset.byteSize)}</span>
        </button>
      {/each}
    </div>
  {/if}

  {#if totalPages > 1}
    <div class="flex items-center justify-end gap-2">
      <Button variant="outline" size="sm" disabled={isLoading || page <= 1} onclick={() => loadLibrary(page - 1)}>
        {$t('media_manager.pagination.previous')}
      </Button>
      <p class="ui:text-muted-foreground text-sm">{page} / {totalPages}</p>
      <Button
        variant="outline"
        size="sm"
        disabled={isLoading || page >= totalPages}
        onclick={() => loadLibrary(page + 1)}
      >
        {$t('media_manager.pagination.next')}
      </Button>
    </div>
  {/if}
</div>
