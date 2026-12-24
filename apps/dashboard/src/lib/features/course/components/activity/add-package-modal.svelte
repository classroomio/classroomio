<script lang="ts">
  import * as Tabs from '@cio/ui/base/tabs';
  import { MediaModal } from '@cio/ui/custom/media-modal';
  import LibraryIcon from '@lucide/svelte/icons/library';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import { t } from '$lib/utils/functions/translations';
  import PackageUpload from './package-upload.svelte';
  import LibraryPackage from './library-package.svelte';
  import type { PackageFingerprint } from '$features/course/utils/types';

  interface Props {
    open?: boolean;
    courseId: string;
    activityId: string;
    assetId?: string | null;
    mode?: 'attach' | 'upgrade' | 'swap';
    inProgressCount?: number;
    currentFingerprint?: PackageFingerprint | null;
    getFreshInProgressCount?: () => Promise<number>;
    onAttached?: (assetId: string) => void;
    onReplaced?: () => void;
    onClose?: () => void;
    onSwapRequest?: () => void;
    onUpgradeRequest?: () => void;
  }

  let {
    open = $bindable(false),
    courseId,
    activityId,
    assetId = null,
    mode = 'attach',
    inProgressCount = 0,
    currentFingerprint = null,
    getFreshInProgressCount,
    onAttached = () => {},
    onReplaced = () => {},
    onClose = () => {},
    onSwapRequest,
    onUpgradeRequest
  }: Props = $props();

  let currentTab = $state<'upload' | 'library'>('upload');
  let isBusy = $state(false);

  const PACKAGE_KEY = 'course.navItem.lessons.activities.package';
  const MODAL_TITLE_KEYS = {
    attach: `${PACKAGE_KEY}.modal_title`,
    upgrade: `${PACKAGE_KEY}.upload_new_version`,
    swap: `${PACKAGE_KEY}.swap_package`
  };

  const modalTitle = $derived($t(MODAL_TITLE_KEYS[mode]));
  const subtitleKey = $derived(
    currentTab === 'library' && mode !== 'upgrade'
      ? 'media_manager.upload.add_media.sources.library.scorm'
      : 'media_manager.upload.add_media.scorm.description'
  );

  function handleOpenChange(isOpen: boolean) {
    if (isBusy && !isOpen) return;

    open = isOpen;
    if (!isOpen) {
      currentTab = 'upload';
      onClose();
    }
  }

  function handleAttached(newAssetId: string) {
    open = false;
    onAttached(newAssetId);
  }

  function handleReplaced() {
    open = false;
    onReplaced();
  }
</script>

<MediaModal
  {open}
  title={modalTitle}
  subtitle={$t(subtitleKey)}
  locked={isBusy}
  testId="add-package-modal"
  onOpenChange={handleOpenChange}
>
  <div class="flex min-h-0 flex-1 flex-col gap-5">
    {#if mode === 'upgrade'}
      {@render packageUpload()}
    {:else}
      <Tabs.Root bind:value={currentTab} class="min-h-0 flex-1 gap-5">
        <Tabs.List class="h-auto flex-wrap justify-start">
          <Tabs.Trigger value="upload" disabled={isBusy && currentTab !== 'upload'} class="flex-none px-3 py-1.5">
            <UploadIcon class="custom text-blue-600" />
            {$t('course.navItem.lessons.activities.package.tabs.upload')}
          </Tabs.Trigger>
          <Tabs.Trigger value="library" disabled={isBusy && currentTab !== 'library'} class="flex-none px-3 py-1.5">
            <LibraryIcon class="custom text-green-600" />
            {$t('course.navItem.lessons.activities.package.tabs.library')}
          </Tabs.Trigger>
        </Tabs.List>
        <Tabs.Content value="upload" class="flex min-h-0 flex-col">
          {@render packageUpload()}
        </Tabs.Content>
        <Tabs.Content value="library" class="flex min-h-0 flex-col">
          <LibraryPackage {courseId} {activityId} currentAssetId={assetId} onAttached={handleAttached} />
        </Tabs.Content>
      </Tabs.Root>
    {/if}
  </div>
</MediaModal>

{#snippet packageUpload()}
  <PackageUpload
    {courseId}
    {activityId}
    {assetId}
    {mode}
    {inProgressCount}
    {currentFingerprint}
    {getFreshInProgressCount}
    bind:isBusy
    onAttached={handleAttached}
    onReplaced={handleReplaced}
    {onSwapRequest}
    {onUpgradeRequest}
  />
{/snippet}
