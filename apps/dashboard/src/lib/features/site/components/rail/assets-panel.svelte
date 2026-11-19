<script lang="ts">
  import { onDestroy } from 'svelte';
  import ImageIcon from '@lucide/svelte/icons/image';
  import SearchIcon from '@lucide/svelte/icons/search';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import { mediaApi } from '$features/media/api';
  import { snackbar } from '$features/ui/snackbar/store';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { uploadImage } from '$lib/utils/services/upload';

  const PAGE_SIZE = 24;

  const uploadLimits = getResolvedUploadLimits();
  const searchBox = new DebouncedSearch({ onApply: () => void loadAssets(1) });

  let isLoading = $state(true);
  let isLoadingMore = $state(false);
  let isUploading = $state(false);
  let loadedOrgId = '';

  const images = $derived(
    mediaApi.assets.flatMap((asset) => {
      const url = asset.sourceUrl ?? asset.thumbnailUrl;

      if (asset.kind !== 'image' || !url) return [];

      return [{ id: asset.id, url, title: asset.title ?? '' }];
    })
  );
  const hasMore = $derived((mediaApi.pagination?.page ?? 1) < (mediaApi.pagination?.totalPages ?? 1));

  async function loadAssets(pageNumber: number) {
    const isFirstPage = pageNumber === 1;

    if (isFirstPage) isLoading = true;
    else isLoadingMore = true;

    await mediaApi.listAssets(
      { kind: 'image', limit: PAGE_SIZE, page: pageNumber, search: searchBox.applied || undefined },
      { abortPrevious: true, append: !isFirstPage }
    );

    isLoading = false;
    isLoadingMore = false;
  }

  $effect(() => {
    const organizationId = $currentOrg.id;

    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void loadAssets(1);
  });

  onDestroy(() => {
    searchBox.destroy();
    mediaApi.cancelListAssetsRequest();
  });

  async function copyImageUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      snackbar.success('site.rail.assets.copied');
    } catch {
      snackbar.error('site.rail.assets.copy_failed');
    }
  }

  async function handleUpload(files: File[]) {
    const file = files[0];

    if (!file) return;

    isUploading = true;

    try {
      const url = await uploadImage(file);
      const asset = await mediaApi.createAsset({
        kind: 'image',
        provider: 'external_url',
        storageProvider: 's3',
        sourceUrl: url,
        mimeType: file.type,
        byteSize: file.size,
        title: file.name,
        isExternal: true
      });

      if (!asset) {
        snackbar.error('site.rail.assets.upload_failed');

        return;
      }

      snackbar.success('site.rail.assets.uploaded');
      await loadAssets(1);
    } catch {
      snackbar.error('site.rail.assets.upload_failed');
    } finally {
      isUploading = false;
    }
  }

  function handleFileRejected() {
    snackbar.error('site.rail.assets.file_rejected');
  }
</script>

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex flex-col gap-3 p-3 pb-2">
    <div class="flex items-center justify-between gap-2">
      <h2 class="text-sm font-semibold">{$t('site.rail.assets.heading')}</h2>

      <FileDropZone.Root
        accept={FileDropZone.ACCEPT_IMAGE}
        maxFileSize={uploadLimits.landingImageBytes}
        onUpload={handleUpload}
        onFileRejected={handleFileRejected}
      >
        <FileDropZone.Trigger
          class="ui:bg-primary ui:text-primary-foreground ui:hover:bg-primary/90 inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium {isUploading
            ? 'pointer-events-none opacity-60'
            : ''}"
        >
          <UploadIcon class="size-3.5" />
          {isUploading ? $t('site.rail.assets.uploading') : $t('site.rail.assets.upload')}
        </FileDropZone.Trigger>
      </FileDropZone.Root>
    </div>

    <div class="relative">
      <SearchIcon
        class="ui:text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2"
      />
      <Input
        type="search"
        class="pl-8"
        value={searchBox.draft}
        placeholder={$t('site.rail.assets.search_placeholder')}
        aria-label={$t('site.rail.assets.search_label')}
        oninput={(event) => searchBox.input(event.currentTarget.value)}
      />
    </div>

    <p class="ui:text-muted-foreground text-xs">{$t('site.rail.assets.hint')}</p>
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-3 pb-4">
    {#if isLoading && images.length === 0}
      <div class="grid grid-cols-2 gap-2" aria-busy="true">
        {#each [0, 1, 2, 3, 4, 5] as index (index)}
          <Skeleton class="aspect-square w-full" />
        {/each}
      </div>
    {:else if images.length === 0}
      <div class="ui:text-muted-foreground flex flex-col items-center gap-2 py-10 text-center text-sm">
        <ImageIcon class="size-8" />
        <p class="text-foreground font-medium">
          {searchBox.applied ? $t('site.rail.assets.empty_search') : $t('site.rail.assets.empty_title')}
        </p>
        {#if !searchBox.applied}
          <p>{$t('site.rail.assets.empty_description')}</p>
        {/if}
      </div>
    {:else}
      <div class="grid grid-cols-2 gap-2">
        {#each images as image (image.id)}
          <button
            type="button"
            class="ui:hover:border-primary ui:focus-visible:ring-ring group relative aspect-square overflow-hidden rounded-md border outline-none focus-visible:ring-2"
            title={$t('site.rail.assets.copy_url')}
            aria-label={$t('site.rail.assets.copy_url_for', { name: image.title || image.id })}
            onclick={() => copyImageUrl(image.url)}
          >
            <img src={image.url} alt={image.title} class="size-full object-cover" loading="lazy" />
          </button>
        {/each}
      </div>

      {#if hasMore}
        <Button
          variant="outline"
          size="sm"
          class="mt-3 w-full"
          loading={isLoadingMore}
          onclick={() => loadAssets((mediaApi.pagination?.page ?? 1) + 1)}
        >
          {$t('site.rail.assets.load_more')}
        </Button>
      {/if}
    {/if}
  </div>
</div>
