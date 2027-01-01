<script lang="ts">
  import * as Item from '@cio/ui/base/item';
  import * as Page from '@cio/ui/base/page';
  import { Button } from '@cio/ui/base/button';
  import { Empty } from '@cio/ui/custom/empty';
  import VideoIcon from '@lucide/svelte/icons/video';
  import { goto, replaceState } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';

  import type { TAssetUpdate } from '@cio/utils/validation/assets';

  import {
    AssetCard,
    AssetUsageDialog,
    DeleteAssetDialog,
    EditAssetDialog,
    ManageThumbnailsDialog,
    MediaFilters,
    StorageCards
  } from '$features/media/components';
  import { appInitApi } from '$features/app/init.svelte';
  import { mediaApi } from '$features/media/api';
  import { LibraryVideoStudio } from '$features/lesson-video';
  import { CHECK_AGAIN_MS, waitForLessonVideo } from '$features/lesson-video/utils/being-made';
  import {
    getAssetDisplayName,
    type AssetKindFilter,
    type AssetStatusFilter,
    type AssetUsageGraph,
    type OrganizationAsset
  } from '$features/media/utils';
  import {
    DEFAULT_MEDIA_LIST_NEXT,
    MEDIA_PAGE_SIZE,
    mergeMediaListSearchParams,
    parseMediaListFilters
  } from '$features/media/utils/media-list-filters';
  import { packageApi } from '$features/course/api/package.svelte';
  import CoursesFromPackagesDialog, {
    type DialogPackage
  } from '$features/course/components/activity/courses-from-packages-dialog.svelte';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { isOrgAdmin } from '$lib/utils/store/org';
  import { DebouncedSearch } from '$lib/utils/functions/debounced-search.svelte';
  import { onDestroy, onMount } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';

  const initialFilters = parseMediaListFilters(page.url.searchParams);

  let isRefreshing = $state(false);
  let isLoadingMore = $state(false);
  let libraryVideoStudio = $state<LibraryVideoStudio>();
  let editOpen = $state(false);
  let usageOpen = $state(false);
  let manageThumbsOpen = $state(false);
  let deleteOpen = $state(false);
  let isSavingAsset = $state(false);
  let isUsageLoading = $state(false);
  let isDeleting = $state(false);
  let downloadingAssetId = $state<string | null>(null);
  let selectedAsset = $state<OrganizationAsset | null>(null);
  let usageData = $state<AssetUsageGraph | null>(null);
  let kind = $state<AssetKindFilter>(initialFilters.kind);
  let status = $state<AssetStatusFilter>(initialFilters.status);

  const assets = $derived(mediaApi.assets);
  const storageSummary = $derived(mediaApi.storageSummary);
  const pagination = $derived(mediaApi.pagination);
  let assetsRequestId = 0;

  let selecting = $state(false);
  let selectedIds = new SvelteSet<string>();
  let scormMeta = $state<Record<string, { moduleCount: number | null; ready: boolean }>>({});
  let coursesDialogOpen = $state(false);
  let coursesDialogPackages = $state<DialogPackage[]>([]);

  const isScormFilter = $derived(kind === 'scorm');
  const selectedCount = $derived(selectedIds.size);

  $effect(() => {
    if (!isScormFilter && selecting) {
      selecting = false;
      selectedIds.clear();
    }
  });

  function scormMetaFor(assetId: string) {
    return scormMeta[assetId] ?? { moduleCount: null, ready: false };
  }

  function isPackageSelectable(asset: OrganizationAsset) {
    return asset.kind === 'scorm' && scormMetaFor(asset.id).ready;
  }

  async function loadScormMeta(requestId: number, scopedAssets: OrganizationAsset[]) {
    const packages = scopedAssets.filter((asset) => asset.kind === 'scorm' && !scormMeta[asset.id]);

    await Promise.all(
      packages.map(async (asset) => {
        const details = await packageApi.get(asset.id);
        if (requestId !== assetsRequestId) return;

        const current = details?.currentVersion ?? null;
        const moduleCount = details ? details.units.filter((unit) => unit.unitType === 'sco').length : null;
        scormMeta = {
          ...scormMeta,
          [asset.id]: { moduleCount, ready: current?.status === 'ready' }
        };
      })
    );
  }

  const searchBox = new DebouncedSearch({
    initial: initialFilters.search,
    onApply: () => {
      void applyMediaFilters();
    }
  });

  let lastUrlSearch = page.url.search;

  $effect(() => {
    const nextUrlSearch = page.url.search;

    if (nextUrlSearch === lastUrlSearch) return;

    lastUrlSearch = nextUrlSearch;
    const filters = parseMediaListFilters(page.url.searchParams);
    kind = filters.kind;
    status = filters.status;
    searchBox.sync(filters.search);
  });

  onMount(() => {
    if (mediaApi.assets.length > 0) {
      void loadScormMeta(assetsRequestId, mediaApi.assets);
    }

    checkAgainForGenerations();
  });

  /** The videos this page waits for. Emptied when the studio opens, which shows what comes of its own video. */
  let videosAwaited: Record<string, boolean> = {};

  $effect(() => {
    for (const { id, videoMaker } of assets) {
      if (videoMaker?.isBeingMade) void waitUntilMade(id, videoMaker.language);
    }
  });

  let checkAgainTimer: ReturnType<typeof setTimeout> | undefined;

  /** Asks once more which videos are being made, because a request sent just before may not have been registered yet. */
  function checkAgainForGenerations() {
    clearTimeout(checkAgainTimer);
    checkAgainTimer = setTimeout(() => {
      if (assets.some(({ videoMaker }) => videoMaker)) void mediaApi.refreshVideoMakerStates(buildAssetsQuery(1));
    }, CHECK_AGAIN_MS);
  }

  async function handleVideoChange() {
    await refreshMediaData();
    checkAgainForGenerations();
  }

  async function waitUntilMade(assetId: string, language: string) {
    const awaited = videosAwaited;
    if (awaited[assetId]) return;

    awaited[assetId] = true;
    const isStopped = () => awaited !== videosAwaited;
    const ended = await waitForLessonVideo({ courseId: null, lessonId: assetId, language, isStopped });
    if (!ended) return;

    delete awaited[assetId];
    if (ended.isMade) snackbar.success('media_manager.video_maker.ready');
    else snackbar.error('lesson_video.state.error');
    await refreshMediaData();
  }

  onDestroy(() => {
    videosAwaited = {};
    clearTimeout(checkAgainTimer);
    searchBox.destroy();
  });

  async function applyMediaFilters() {
    const filters = {
      search: searchBox.applied,
      kind,
      status
    };
    const nextParams = mergeMediaListSearchParams(page.url.searchParams, filters, DEFAULT_MEDIA_LIST_NEXT);
    const nextSearch = nextParams.toString();

    if (nextSearch === page.url.searchParams.toString()) return;

    mediaApi.cancelListAssetsRequest();
    const nextUrl = `${page.url.pathname}${nextSearch ? `?${nextSearch}` : ''}${page.url.hash}`;
    await goto(resolve(nextUrl, {}), { replaceState: true, keepFocus: true, noScroll: true });
  }

  function updateLoadedPagesQuery(nextPage: number) {
    const filters = {
      search: searchBox.applied,
      kind,
      status
    };
    const nextParams = mergeMediaListSearchParams(page.url.searchParams, filters, nextPage);
    const nextSearch = nextParams.toString();

    if (nextSearch === page.url.searchParams.toString()) return;

    const nextUrl = `${page.url.pathname}${nextSearch ? `?${nextSearch}` : ''}${page.url.hash}`;
    replaceState(resolve(nextUrl, {}), page.state);
  }

  function buildAssetsQuery(pageNumber: number) {
    return {
      page: pageNumber,
      limit: MEDIA_PAGE_SIZE,
      search: searchBox.applied || undefined,
      kind: kind === 'all' ? undefined : kind,
      status: status === 'all' ? undefined : status
    };
  }

  async function loadAssetPages(pagesToLoad: number) {
    const requestId = ++assetsRequestId;
    isRefreshing = true;
    try {
      for (let pageNumber = 1; pageNumber <= pagesToLoad; pageNumber += 1) {
        await mediaApi.listAssets(buildAssetsQuery(pageNumber), {
          abortPrevious: true,
          append: pageNumber > 1
        });

        if (requestId !== assetsRequestId) return;
        if (mediaApi.pagination?.page !== pageNumber) return;
        if (pageNumber >= (pagination?.totalPages ?? 1)) break;
      }

      if (requestId === assetsRequestId) {
        selectedIds.clear();
        scormMeta = {};
        await loadScormMeta(requestId, mediaApi.assets);
      }
    } finally {
      if (requestId === assetsRequestId) isRefreshing = false;
    }
  }

  function handleFiltersApply() {
    void applyMediaFilters();
  }

  async function loadMoreAssets() {
    if (!pagination || isLoadingMore || isRefreshing) return;

    const nextPage = pagination.page + 1;
    isLoadingMore = true;
    try {
      await mediaApi.listAssets(buildAssetsQuery(nextPage), { abortPrevious: true, append: true });

      if (mediaApi.pagination?.page === nextPage) {
        updateLoadedPagesQuery(nextPage);
        await loadScormMeta(assetsRequestId, mediaApi.assets);
      }
    } finally {
      isLoadingMore = false;
    }
  }

  async function refreshStorageSummary() {
    await mediaApi.getStorageSummary();
  }

  export async function refreshMediaData() {
    const pagesToLoad = Math.max(pagination?.page ?? 1, 1);
    await Promise.all([loadAssetPages(pagesToLoad), refreshStorageSummary()]);
  }

  function openEditAsset(asset: OrganizationAsset) {
    selectedAsset = asset;
    editOpen = true;
  }

  export function openVideoStudio(asset: OrganizationAsset) {
    if (!asset.videoMaker) return;

    videosAwaited = {};

    void libraryVideoStudio?.openVideo(asset.id, getAssetDisplayName(asset), asset.videoMaker.language);
  }

  function openManageThumbnails(asset: OrganizationAsset) {
    selectedAsset = asset;
    manageThumbsOpen = true;
  }

  async function saveAsset(fields: TAssetUpdate) {
    if (!selectedAsset) return;

    isSavingAsset = true;
    try {
      const updated = await mediaApi.updateAsset(selectedAsset.id, fields);
      if (!updated) return;

      selectedAsset = updated;
      editOpen = false;
      snackbar.success('snackbar.media_manager.update_success');
      await refreshStorageSummary();
    } finally {
      isSavingAsset = false;
    }
  }

  async function loadUsage(asset: OrganizationAsset) {
    isUsageLoading = true;
    try {
      usageData = await mediaApi.getAssetUsage(asset.id);
    } finally {
      isUsageLoading = false;
    }
  }

  async function openUsage(asset: OrganizationAsset) {
    selectedAsset = asset;
    usageOpen = true;
    usageData = null;
    await loadUsage(asset);
  }

  async function refreshUsage() {
    if (!selectedAsset) return;

    await loadUsage(selectedAsset);
  }

  function resetUsageModalState() {
    selectedAsset = null;
    usageData = null;
    isUsageLoading = false;
  }

  async function openDelete(asset: OrganizationAsset) {
    selectedAsset = asset;
    deleteOpen = true;
    usageData = null;
    await loadUsage(asset);
  }

  async function confirmDelete() {
    if (!selectedAsset) return;

    isDeleting = true;
    try {
      const deleted = await mediaApi.deleteAsset(selectedAsset.id);
      if (!deleted) {
        await refreshUsage();
        return;
      }

      deleteOpen = false;
      void appInitApi.refreshAccountDataInBackground();
      await refreshStorageSummary();
    } finally {
      isDeleting = false;
    }
  }

  function handleDeleteOpenChange(isOpen: boolean) {
    if (!isOpen) {
      resetUsageModalState();
    }
  }

  async function downloadAsset(asset: OrganizationAsset) {
    downloadingAssetId = asset.id;
    try {
      const url = await mediaApi.getAssetDownloadUrl(asset);
      if (!url) {
        snackbar.error('snackbar.media_manager.download_failed');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    } finally {
      downloadingAssetId = null;
    }
  }

  function handleUsageOpenChange(isOpen: boolean) {
    if (!isOpen) {
      resetUsageModalState();
    }
  }

  function toggleSelecting() {
    selecting = !selecting;
    selectedIds.clear();
  }

  function togglePackageSelected(asset: OrganizationAsset) {
    if (!isPackageSelectable(asset)) return;

    if (selectedIds.has(asset.id)) selectedIds.delete(asset.id);
    else selectedIds.add(asset.id);
  }

  function openCoursesDialog(scopedAssets: OrganizationAsset[]) {
    const selectable = scopedAssets.filter((asset) => isPackageSelectable(asset));
    if (selectable.length === 0) return;

    coursesDialogPackages = selectable.map((asset) => ({
      assetId: asset.id,
      title: asset.title?.trim() || asset.id,
      moduleCount: scormMetaFor(asset.id).moduleCount
    }));
    coursesDialogOpen = true;
  }

  function handleCoursesCreated() {
    coursesDialogOpen = false;
    coursesDialogPackages = [];
    selecting = false;
    selectedIds.clear();
    void refreshMediaData();
  }

  function handleCoursesDialogOpenChange(isOpen: boolean) {
    if (!isOpen) {
      coursesDialogPackages = [];
    }
  }

  const hasMore = $derived(Boolean(pagination && pagination.page < pagination.totalPages));
</script>

<StorageCards {storageSummary} />

<Page.BodyHeader class="flex-col flex-wrap! items-start! gap-3 lg:flex-row">
  <MediaFilters
    bind:kind
    bind:status
    searchDraft={searchBox.draft}
    onSearchInput={(nextValue) => searchBox.input(nextValue)}
    {isRefreshing}
    onApply={handleFiltersApply}
    onRefresh={refreshMediaData}
  />
  {#if isScormFilter}
    <div class="flex flex-wrap items-center gap-2">
      <Button
        variant={selecting ? 'secondary' : 'outline'}
        size="sm"
        onclick={toggleSelecting}
        testId="media-scorm-select"
      >
        {selecting ? $t('media_manager.scorm.cancel_select') : $t('media_manager.scorm.select')}
      </Button>
      {#if selecting}
        <p class="ui:text-muted-foreground text-sm" aria-live="polite">
          {$t('media_manager.scorm.selected_count', { count: selectedCount })}
        </p>
        <Button
          variant="default"
          size="sm"
          disabled={selectedCount === 0}
          onclick={() => openCoursesDialog(assets.filter((asset) => selectedIds.has(asset.id)))}
          testId="media-create-courses"
        >
          {$t('media_manager.scorm.create_n_courses', { count: selectedCount })}
        </Button>
      {/if}
    </div>
  {/if}
</Page.BodyHeader>

{#if assets.length === 0}
  <Empty
    title={$t('media_manager.empty')}
    description={$t('media_manager.empty_description')}
    icon={VideoIcon}
    variant="page"
  />
{:else}
  <Item.Group class="grid! w-full grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
    {#each assets as asset (asset.id)}
      <AssetCard
        {asset}
        {downloadingAssetId}
        onEdit={openEditAsset}
        onOpenStudio={openVideoStudio}
        onUsage={openUsage}
        onDownload={downloadAsset}
        onManageThumbnails={openManageThumbnails}
        onDelete={$isOrgAdmin ? openDelete : undefined}
        selectable={selecting}
        selected={selectedIds.has(asset.id)}
        selectDisabled={selecting && !isPackageSelectable(asset)}
        scormModuleCount={asset.kind === 'scorm' ? scormMetaFor(asset.id).moduleCount : null}
        scormReady={asset.kind === 'scorm' ? scormMetaFor(asset.id).ready : false}
        onToggleSelect={togglePackageSelected}
        onCreateCourse={(single) => openCoursesDialog([single])}
      />
    {/each}
  </Item.Group>
{/if}

{#if hasMore}
  <div class="flex justify-center">
    <Button variant="secondary" loading={isLoadingMore} disabled={isRefreshing} onclick={loadMoreAssets}>
      {$t('courses.load_more')}
    </Button>
  </div>
{/if}

<LibraryVideoStudio bind:this={libraryVideoStudio} onVideoChange={() => void handleVideoChange()} />

<EditAssetDialog bind:open={editOpen} asset={selectedAsset} isSaving={isSavingAsset} onSave={saveAsset} />

<ManageThumbnailsDialog bind:open={manageThumbsOpen} asset={selectedAsset} />

<AssetUsageDialog
  bind:open={usageOpen}
  {selectedAsset}
  {usageData}
  isLoading={isUsageLoading}
  onRefresh={refreshUsage}
  onOpenChange={handleUsageOpenChange}
/>

<DeleteAssetDialog
  bind:open={deleteOpen}
  asset={selectedAsset}
  {usageData}
  isLoadingUsage={isUsageLoading}
  {isDeleting}
  onConfirm={confirmDelete}
  onRefresh={refreshUsage}
  onOpenChange={handleDeleteOpenChange}
/>

<CoursesFromPackagesDialog
  bind:open={coursesDialogOpen}
  packages={coursesDialogPackages}
  onCreated={handleCoursesCreated}
  onOpenChange={handleCoursesDialogOpenChange}
/>
