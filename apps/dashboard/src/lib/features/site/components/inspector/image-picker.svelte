<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Tabs from '@cio/ui/base/tabs';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import { Button } from '@cio/ui/base/button';
  import { Spinner } from '@cio/ui/base/spinner';
  import { InputField } from '@cio/ui/custom/input-field';
  import ImageIcon from '@lucide/svelte/icons/image';
  import { ZSiteMediaUrl, type TSiteImage } from '@cio/utils/validation/site';

  import { mediaApi } from '$features/media/api';
  import { snackbar } from '$features/ui/snackbar/store';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { t } from '$lib/utils/functions/translations';
  import { uploadImage } from '$lib/utils/services/upload';

  interface Props {
    value?: TSiteImage;
    onchange: (image: TSiteImage | undefined) => void;
    requireAlt?: boolean;
  }

  const LIBRARY_PAGE_SIZE = 48;

  let { value, onchange, requireAlt = true }: Props = $props();

  const uploadLimits = getResolvedUploadLimits();
  const uid = $props.id();

  let isOpen = $state(false);
  let isUploading = $state(false);
  let isLibraryLoading = $state(false);
  let activeTab = $state('library');

  const libraryImages = $derived(
    mediaApi.assets.flatMap((asset) => {
      const url = asset.sourceUrl ?? asset.thumbnailUrl;

      if (!url || !ZSiteMediaUrl.safeParse(url).success) return [];

      return [{ id: asset.id, url, title: asset.title ?? '' }];
    })
  );
  const isAltMissing = $derived(requireAlt && !!value && !value.alt.trim());

  async function loadLibrary() {
    isLibraryLoading = true;

    await mediaApi.listAssets({ kind: 'image', limit: LIBRARY_PAGE_SIZE, page: 1 }, { abortPrevious: true });

    isLibraryLoading = false;
  }

  function handleOpenChange(nextOpen: boolean) {
    isOpen = nextOpen;

    if (!nextOpen) return;

    activeTab = 'library';
    void loadLibrary();
  }

  function selectImage(url: string, assetId: string) {
    onchange({ url, assetId, alt: value?.alt ?? '' });
    isOpen = false;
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
        snackbar.error('site.inspector.image.upload_failed');

        return;
      }

      selectImage(url, asset.id);
    } catch {
      snackbar.error('site.inspector.image.upload_failed');
    } finally {
      isUploading = false;
    }
  }

  function handleFileRejected() {
    snackbar.error('site.inspector.image.file_rejected');
  }
</script>

<div class="flex flex-col gap-3">
  <div class="flex items-center gap-3">
    <div
      class="ui:bg-muted ui:text-muted-foreground flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-md border"
    >
      {#if value}
        <img src={value.url} alt={value.alt} class="size-full object-cover" />
      {:else}
        <ImageIcon class="size-5" />
      {/if}
    </div>

    <div class="flex flex-wrap gap-2">
      <Button variant="outline" size="sm" onclick={() => handleOpenChange(true)}>
        {value ? $t('site.inspector.image.replace') : $t('site.inspector.image.choose')}
      </Button>
      {#if value}
        <Button variant="ghost" size="sm" onclick={() => onchange(undefined)}>
          {$t('site.inspector.image.remove')}
        </Button>
      {/if}
    </div>
  </div>

  {#if value}
    <InputField
      name={`image-alt-${uid}`}
      label={$t('site.inspector.image.alt')}
      placeholder={$t('site.inspector.image.alt_placeholder')}
      value={value.alt}
      isRequired={requireAlt}
      maxLength={300}
      errorMessage={isAltMissing ? $t('site.inspector.image.alt_required') : ''}
      onInput={(event) => onchange({ ...value, alt: event.currentTarget.value })}
    />
  {/if}
</div>

<Dialog.Root open={isOpen} onOpenChange={handleOpenChange}>
  <Dialog.Content class="max-w-xl!">
    <Dialog.Header>
      <Dialog.Title>{$t('site.inspector.image.dialog_title')}</Dialog.Title>
      <Dialog.Description>{$t('site.inspector.image.dialog_description')}</Dialog.Description>
    </Dialog.Header>

    <Tabs.Root bind:value={activeTab}>
      <Tabs.List class="w-full">
        <Tabs.Trigger value="library">{$t('site.inspector.image.tab_library')}</Tabs.Trigger>
        <Tabs.Trigger value="upload">{$t('site.inspector.image.tab_upload')}</Tabs.Trigger>
      </Tabs.List>

      <Tabs.Content value="library">
        {#if isLibraryLoading && libraryImages.length === 0}
          <div class="flex min-h-40 items-center justify-center">
            <Spinner class="ui:size-5 ui:text-muted-foreground" />
          </div>
        {:else if libraryImages.length === 0}
          <p class="ui:text-muted-foreground py-8 text-center text-sm">{$t('site.inspector.image.library_empty')}</p>
        {:else}
          <div class="grid max-h-80 grid-cols-3 gap-2 overflow-y-auto">
            {#each libraryImages as image (image.id)}
              <button
                type="button"
                class="ui:hover:border-primary aspect-square overflow-hidden rounded-md border"
                aria-label={image.title || $t('site.inspector.image.select')}
                onclick={() => selectImage(image.url, image.id)}
              >
                <img src={image.url} alt={image.title} class="size-full object-cover" />
              </button>
            {/each}
          </div>
        {/if}
      </Tabs.Content>

      <Tabs.Content value="upload">
        {#if isUploading}
          <div class="flex min-h-40 items-center justify-center gap-2 text-sm">
            <Spinner class="ui:size-5 ui:text-muted-foreground" />
            {$t('site.inspector.image.uploading')}
          </div>
        {:else}
          <FileDropZone.Root
            accept={FileDropZone.ACCEPT_IMAGE}
            maxFileSize={uploadLimits.landingImageBytes}
            onUpload={handleUpload}
            onFileRejected={handleFileRejected}
          >
            <FileDropZone.Trigger label={$t('site.inspector.image.drop')} formatMaxSize={() => ''} />
          </FileDropZone.Root>
        {/if}
      </Tabs.Content>
    </Tabs.Root>
  </Dialog.Content>
</Dialog.Root>
