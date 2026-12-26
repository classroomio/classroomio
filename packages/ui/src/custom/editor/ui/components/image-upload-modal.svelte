<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Editor } from '@tiptap/core';
  import * as Dialog from '$src/base/dialog';
  import * as UnderlineTabs from '../../../underline-tabs';
  import * as ImageCropper from '../../../image-cropper';
  import { Button } from '$src/base/button';
  import { InputField } from '../../../input-field';
  import UploadCloudIcon from '@lucide/svelte/icons/upload-cloud';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import SearchIcon from '@lucide/svelte/icons/search';
  import { cn } from '$src/tools';
  import type { UnsplashPhoto } from '../../types';

  type ImageUploadTab = 'upload' | 'library' | 'unsplash' | 'link';

  interface Props {
    editor?: Editor;
    open?: boolean;
    onImageUpload?: (file: File) => Promise<string>;
    onSearchUnsplash?: (query: string) => Promise<UnsplashPhoto[]>;
    onImageSelect?: (url: string) => void;
    cropAspect?: number;
    /** Crop after upload when an aspect ratio is required. Off by default (editor images have no size rule). */
    enableCrop?: boolean;
    /** Content of an extra tab for picking an image the host already stores, such as a media library. */
    library?: Snippet<[{ select: (url: string) => void }]>;
    libraryLabel?: string;
    /** Content shown in the Unsplash tab until the user searches, such as a curated set of photos. */
    unsplashBrowse?: Snippet<[{ select: (url: string) => void }]>;
    unsplashLabel?: string;
    /** Called with the picked Unsplash photo so the host can trigger Unsplash's download tracking. */
    onUnsplashSelect?: (photo: UnsplashPhoto) => void;
    title?: string;
    /** The tab the modal opens on; it is also shown first. */
    initialTab?: ImageUploadTab;
    /** Rejects larger files before they reach the cropper. */
    maxFileSize?: number;
    onUnsupportedFile?: (file: File) => void;
    /** Replaces the default dialog width classes. */
    class?: string;
  }

  let {
    editor,
    open = $bindable(false),
    onImageUpload,
    onSearchUnsplash,
    onImageSelect,
    cropAspect,
    enableCrop = !!cropAspect,
    library,
    libraryLabel = 'Library',
    unsplashBrowse,
    unsplashLabel = 'Unsplash',
    onUnsplashSelect,
    title = 'Insert image',
    initialTab,
    maxFileSize,
    onUnsupportedFile,
    class: className
  }: Props = $props();

  const UNSPLASH_UTM = 'utm_source=classroomio&utm_medium=referral';

  const availableTabs = $derived<{ label: string; value: ImageUploadTab }[]>([
    ...(onImageUpload ? [{ label: 'Upload', value: 'upload' as const }] : []),
    ...(library ? [{ label: libraryLabel, value: 'library' as const }] : []),
    ...(onSearchUnsplash ? [{ label: unsplashLabel, value: 'unsplash' as const }] : []),
    { label: 'Link', value: 'link' as const }
  ]);

  const tabs = $derived([
    ...availableTabs.filter((tab) => tab.value === initialTab),
    ...availableTabs.filter((tab) => tab.value !== initialTab)
  ]);

  let currentTab = $state<ImageUploadTab>(initialTab ?? tabs[0].value);
  let cropperSrc = $state('');
  let isUploading = $state(false);

  let imageUrl = $state('');

  let searchQuery = $state('');
  let isSearching = $state(false);
  let unsplashImages: UnsplashPhoto[] = $state([]);
  let searchError = $state('');
  let searchedQuery = $state('');

  const showUnsplashBrowse = $derived(!!unsplashBrowse && (!searchQuery.trim() || !searchedQuery));

  function handleImageSelect(src: string) {
    if (!src) return;
    if (onImageSelect) {
      onImageSelect(src);
    } else if (editor && !editor.isDestroyed) {
      editor.chain().focus().setImage({ src }).run();
    }
    open = false;
  }

  function handleUnsplashPhotoSelect(photo: UnsplashPhoto) {
    onUnsplashSelect?.(photo);
    handleImageSelect(photo.urls.regular);
  }

  async function uploadSelectedFile(file: File) {
    if (!onImageUpload) return;
    try {
      isUploading = true;
      const url = await onImageUpload(file);
      if (url) handleImageSelect(url);
    } catch (error) {
      console.error('Image upload failed:', error);
      window.alert('Failed to upload image');
    } finally {
      isUploading = false;
    }
  }

  async function handleCropped(croppedUrl: string) {
    const file = await ImageCropper.getFileFromUrl(croppedUrl);
    await uploadSelectedFile(file);
  }

  function handleUnsupportedFile(file: File) {
    if (onUnsupportedFile) {
      onUnsupportedFile(file);
      return;
    }

    window.alert(`Unsupported image: ${file.type}`);
  }

  function handleUrlInsert() {
    if (imageUrl.trim()) handleImageSelect(imageUrl.trim());
  }

  async function handleUnsplashSearch() {
    if (!onSearchUnsplash) return;
    if (unsplashBrowse && !searchQuery.trim()) {
      searchedQuery = '';
      return;
    }

    isSearching = true;
    searchError = '';
    searchedQuery = searchQuery.trim();
    try {
      unsplashImages = await onSearchUnsplash(searchQuery || 'nature landscape architecture');
    } catch (error) {
      console.error('Error fetching images from Unsplash:', error);
      unsplashImages = [];
      searchError = 'Failed to fetch images from Unsplash. Please try again.';
    } finally {
      isSearching = false;
    }
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class={cn('ui:z-[300]! ui:w-[95%]', className ?? 'ui:max-w-2xl!')}>
    <Dialog.Header>
      <Dialog.Title>{title}</Dialog.Title>
    </Dialog.Header>
    <div class="ui:w-full ui:p-2">
      <UnderlineTabs.Root bind:value={currentTab}>
        <UnderlineTabs.List>
          {#each tabs as tab}
            <UnderlineTabs.Trigger value={tab.value}>
              {tab.label}
            </UnderlineTabs.Trigger>
          {/each}
        </UnderlineTabs.List>

        {#if onImageUpload}
          <UnderlineTabs.Content value="upload">
            <div class="ui:w-full">
              <ImageCropper.Root
                bind:src={cropperSrc}
                onCropped={handleCropped}
                onFileSelected={enableCrop ? undefined : uploadSelectedFile}
                onUnsupportedFile={handleUnsupportedFile}
                {maxFileSize}
                accept=".jpg, .jpeg, .png, .webp"
                disabled={isUploading}
                skipCrop={!enableCrop}
              >
                <ImageCropper.UploadTrigger
                  class="ui:flex ui:w-full ui:cursor-pointer ui:flex-col ui:items-center ui:justify-center ui:gap-2 ui:rounded-lg ui:border-2 ui:border-dashed ui:border-input ui:bg-muted/30 ui:px-6 ui:py-10 ui:text-center ui:transition-colors ui:hover:bg-muted/60"
                >
                  {#if isUploading}
                    <LoaderCircle class="ui:text-muted-foreground ui:size-6 ui:animate-spin" />
                    <p class="ui:m-0 ui:text-sm ui:font-medium">Uploading…</p>
                  {:else}
                    <UploadCloudIcon class="ui:text-muted-foreground" size={28} />
                    <p class="ui:m-0 ui:text-sm ui:font-medium">Drag and drop an image here, or click to select</p>
                    <p class="ui:m-0 ui:text-xs ui:text-muted-foreground">Accepted: jpeg, jpg, png, webp</p>
                  {/if}
                </ImageCropper.UploadTrigger>

                {#if enableCrop}
                  <ImageCropper.Dialog class="ui:z-[350]!">
                    <ImageCropper.Cropper cropShape="rect" {...cropAspect ? { aspect: cropAspect } : {}} />
                    <ImageCropper.Controls>
                      <ImageCropper.Cancel />
                      <ImageCropper.Crop />
                    </ImageCropper.Controls>
                  </ImageCropper.Dialog>
                {/if}
              </ImageCropper.Root>
            </div>
          </UnderlineTabs.Content>
        {/if}

        {#if library}
          <UnderlineTabs.Content value="library">
            <div class="ui:p-1">
              {@render library({ select: handleImageSelect })}
            </div>
          </UnderlineTabs.Content>
        {/if}

        {#if onSearchUnsplash}
          <UnderlineTabs.Content value="unsplash">
            <div class="ui:h-full ui:overflow-y-auto">
              <form
                onsubmit={(e) => {
                  e.preventDefault();
                  handleUnsplashSearch();
                }}
                class="ui:mt-1 ui:flex ui:gap-2 ui:pb-3"
              >
                <div class="ui:flex-1">
                  <InputField bind:value={searchQuery} placeholder="Search images on Unsplash..." />
                </div>
                <Button type="submit" variant="outline" loading={isSearching}>
                  <SearchIcon size={16} />
                </Button>
              </form>
              {#if showUnsplashBrowse && unsplashBrowse}
                {@render unsplashBrowse({ select: handleImageSelect })}
              {:else if searchError}
                <p class="ui:py-7 ui:text-center ui:text-sm ui:text-destructive">{searchError}</p>
              {:else if unsplashImages.length > 0}
                <div class="ui:grid ui:max-h-[400px] ui:grid-cols-4 ui:gap-3 ui:overflow-y-auto ui:p-1">
                  {#each unsplashImages as photo (photo.id)}
                    <div>
                      <button
                        type="button"
                        data-unsplash-result
                        onclick={() => handleUnsplashPhotoSelect(photo)}
                        class="ui:group ui:relative ui:aspect-[3/2] ui:w-full ui:overflow-hidden ui:rounded-md"
                      >
                        <img
                          src={photo.urls.regular}
                          alt={photo.alt_description}
                          class="ui:h-full ui:w-full ui:object-cover ui:transition-opacity ui:group-hover:opacity-80"
                        />
                      </button>
                      {#if photo.user?.name}
                        <p class="ui:mt-1 ui:truncate ui:text-center ui:text-xs ui:font-light ui:text-muted-foreground">
                          <a
                            href="https://unsplash.com/@{photo.user.username}?{UNSPLASH_UTM}"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="ui:hover:text-primary ui:underline">{photo.user.name}</a
                          >
                          on
                          <a
                            href="https://unsplash.com/?{UNSPLASH_UTM}"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="ui:hover:text-primary ui:underline">Unsplash</a
                          >
                        </p>
                      {/if}
                    </div>
                  {/each}
                </div>
              {:else if !isSearching}
                <p class="ui:py-7 ui:text-center ui:text-sm ui:text-muted-foreground">Search for images on Unsplash</p>
              {/if}
            </div>
          </UnderlineTabs.Content>
        {/if}

        <UnderlineTabs.Content value="link">
          <div class="ui:flex ui:flex-col ui:gap-3 ui:p-1">
            <InputField bind:value={imageUrl} placeholder="https://example.com/image.png" />
            <Button type="button" onclick={handleUrlInsert} class="ui:self-start">Insert</Button>
          </div>
        </UnderlineTabs.Content>
      </UnderlineTabs.Root>
    </div>
  </Dialog.Content>
</Dialog.Root>
