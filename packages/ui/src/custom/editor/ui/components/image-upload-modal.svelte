<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { Editor } from '@tiptap/core';
  import * as Tabs from '$src/base/tabs';
  import { MediaModal } from '../../../media-modal';
  import * as ImageCropper from '../../../image-cropper';
  import { Button } from '$src/base/button';
  import { InputField } from '../../../input-field';
  import UploadCloudIcon from '@lucide/svelte/icons/upload-cloud';
  import LoaderCircle from '@lucide/svelte/icons/loader-circle';
  import SearchIcon from '@lucide/svelte/icons/search';
  import ImageIcon from '@lucide/svelte/icons/image';
  import LinkIcon from '@lucide/svelte/icons/link';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import LibraryIcon from '@lucide/svelte/icons/library';
  import type { Component } from 'svelte';
  import type { ImageUploadModalLabels, ImageUploadModalTab, UnsplashPhoto } from '../../types';

  interface Props {
    editor?: Editor;
    open?: boolean;
    onImageUpload?: (file: File) => Promise<string>;
    onSearchUnsplash?: (query: string) => Promise<UnsplashPhoto[]>;
    onImageSelect?: (url: string) => void;
    cropAspect?: number;
    /** Crop after upload when an aspect ratio is required. Off by default (editor images have no size rule). */
    enableCrop?: boolean;
    labels?: ImageUploadModalLabels;
    /** Content of an extra tab for picking an image the host already stores, such as a media library. */
    library?: Snippet<[{ select: (url: string) => void }]>;
  }

  const DEFAULT_LABELS: ImageUploadModalLabels = {
    title: 'Add image',
    tabs: { upload: 'Upload', library: 'Library', unsplash: 'Unsplash', link: 'Link' },
    subtitles: {
      upload: 'Upload a JPG, PNG or WEBP image from your computer',
      library: 'Pick an image from your media library',
      unsplash: 'Search free photos on Unsplash',
      link: 'Paste a link to an image on the web'
    },
    dropLabel: 'Drag and drop an image here, or click to select',
    accepted: 'Accepted: jpeg, jpg, png, webp',
    uploading: 'Uploading…',
    uploadFailed: 'Failed to upload image',
    unsupported: (type) => `Unsupported image: ${type}`,
    searchPlaceholder: 'Search images on Unsplash...',
    searchLabel: 'Search',
    searchPrompt: 'Search for images on Unsplash',
    searchFailed: 'Failed to fetch images from Unsplash. Please try again.',
    photoBy: 'By',
    linkPlaceholder: 'https://example.com/image.png',
    insert: 'Insert'
  };

  const TAB_ICONS: Record<ImageUploadModalTab, { icon: Component; class: string }> = {
    upload: { icon: UploadIcon, class: 'custom ui:text-blue-600' },
    library: { icon: LibraryIcon, class: 'custom ui:text-green-600' },
    unsplash: { icon: ImageIcon, class: 'custom ui:text-foreground' },
    link: { icon: LinkIcon, class: 'custom ui:text-violet-600' }
  };

  let {
    editor,
    open = $bindable(false),
    onImageUpload,
    onSearchUnsplash,
    onImageSelect,
    cropAspect,
    enableCrop = !!cropAspect,
    labels = DEFAULT_LABELS,
    library
  }: Props = $props();

  const tabs = $derived<ImageUploadModalTab[]>([
    ...(onImageUpload ? (['upload'] as const) : []),
    ...(library ? (['library'] as const) : []),
    ...(onSearchUnsplash ? (['unsplash'] as const) : []),
    'link'
  ]);

  let pickedTab = $state<ImageUploadModalTab | null>(null);
  const currentTab = $derived(pickedTab && tabs.includes(pickedTab) ? pickedTab : tabs[0]);
  let cropperSrc = $state('');
  let isUploading = $state(false);

  let imageUrl = $state('');

  let searchQuery = $state('');
  let isSearching = $state(false);
  let unsplashImages: UnsplashPhoto[] = $state([]);
  let searchError = $state('');

  function handleImageSelect(src: string) {
    if (!src) return;
    if (onImageSelect) {
      onImageSelect(src);
    } else if (editor && !editor.isDestroyed) {
      editor.chain().focus().setImage({ src }).run();
    }
    open = false;
  }

  async function uploadSelectedFile(file: File) {
    if (!onImageUpload) return;
    try {
      isUploading = true;
      const url = await onImageUpload(file);
      if (url) handleImageSelect(url);
    } catch (error) {
      console.error('Image upload failed:', error);
      window.alert(labels.uploadFailed);
    } finally {
      isUploading = false;
    }
  }

  async function handleCropped(croppedUrl: string) {
    const file = await ImageCropper.getFileFromUrl(croppedUrl);
    await uploadSelectedFile(file);
  }

  function handleUnsupportedFile(file: File) {
    window.alert(labels.unsupported(file.type));
  }

  function handleUrlInsert() {
    if (imageUrl.trim()) handleImageSelect(imageUrl.trim());
  }

  async function handleUnsplashSearch() {
    if (!onSearchUnsplash) return;
    isSearching = true;
    searchError = '';
    try {
      unsplashImages = await onSearchUnsplash(searchQuery || 'nature landscape architecture');
    } catch (error) {
      console.error('Error fetching images from Unsplash:', error);
      unsplashImages = [];
      searchError = labels.searchFailed;
    } finally {
      isSearching = false;
    }
  }
</script>

<MediaModal
  bind:open
  title={labels.title}
  subtitle={labels.subtitles[currentTab]}
  class="ui:z-[300]!"
  testId="image-upload-modal"
>
  <div class="ui:flex ui:min-h-0 ui:flex-1 ui:flex-col ui:gap-5">
    <Tabs.Root
      value={currentTab}
      onValueChange={(value) => (pickedTab = value as ImageUploadModalTab)}
      class="ui:min-h-0 ui:flex-1 ui:gap-5"
    >
      <Tabs.List class="ui:h-auto ui:flex-wrap ui:justify-start">
        {#each tabs as tab (tab)}
          {@const TabIcon = TAB_ICONS[tab].icon}
          <Tabs.Trigger value={tab} class="ui:flex-none ui:px-3 ui:py-1.5">
            <TabIcon class={TAB_ICONS[tab].class} />
            {labels.tabs[tab]}
          </Tabs.Trigger>
        {/each}
      </Tabs.List>

      {#if onImageUpload}
        <Tabs.Content value="upload" class="ui:flex ui:min-h-0 ui:flex-col">
          <div class="ui:flex ui:w-full ui:flex-1 ui:flex-col">
            <ImageCropper.Root
              bind:src={cropperSrc}
              onCropped={handleCropped}
              onFileSelected={enableCrop ? undefined : uploadSelectedFile}
              onUnsupportedFile={handleUnsupportedFile}
              accept=".jpg, .jpeg, .png, .webp"
              disabled={isUploading}
              skipCrop={!enableCrop}
            >
              <ImageCropper.UploadTrigger
                class="ui:hover:bg-accent/25 ui:flex ui:min-h-48 ui:w-full ui:flex-1 ui:cursor-pointer ui:flex-col ui:place-items-center ui:justify-center ui:gap-2 ui:rounded-lg ui:border ui:border-dashed ui:p-6 ui:text-center ui:transition-all"
              >
                <span
                  class="ui:border-border ui:text-muted-foreground ui:flex ui:size-14 ui:place-items-center ui:justify-center ui:rounded-full ui:border ui:border-dashed"
                >
                  {#if isUploading}
                    <LoaderCircle class="ui:size-7 ui:animate-spin" />
                  {:else}
                    <UploadCloudIcon class="ui:size-7" />
                  {/if}
                </span>
                <span class="ui:text-muted-foreground">{isUploading ? labels.uploading : labels.dropLabel}</span>
                {#if !isUploading}
                  <span class="ui:text-muted-foreground/75 ui:text-sm">{labels.accepted}</span>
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
        </Tabs.Content>
      {/if}

      {#if library}
        <Tabs.Content value="library" class="ui:flex ui:min-h-0 ui:flex-col">
          {@render library({ select: handleImageSelect })}
        </Tabs.Content>
      {/if}

      {#if onSearchUnsplash}
        <Tabs.Content value="unsplash" class="ui:flex ui:min-h-0 ui:flex-col">
          <div class="ui:flex ui:min-h-0 ui:flex-1 ui:flex-col">
            <form
              onsubmit={(e) => {
                e.preventDefault();
                handleUnsplashSearch();
              }}
              class="ui:mt-1 ui:flex ui:gap-2 ui:pb-3"
            >
              <div class="ui:flex-1">
                <InputField bind:value={searchQuery} placeholder={labels.searchPlaceholder} />
              </div>
              <Button type="submit" variant="secondary" loading={isSearching} aria-label={labels.searchLabel}>
                <SearchIcon size={16} />
              </Button>
            </form>
            {#if searchError}
              <p class="ui:py-7 ui:text-center ui:text-sm ui:text-destructive">{searchError}</p>
            {:else if unsplashImages.length > 0}
              <div
                class="ui:grid ui:min-h-0 ui:flex-1 ui:grid-cols-4 ui:content-start ui:gap-3 ui:overflow-y-auto ui:p-1"
              >
                {#each unsplashImages as photo (photo.id)}
                  <div>
                    <button
                      type="button"
                      onclick={() => handleImageSelect(photo.urls.regular)}
                      class="ui:group ui:relative ui:aspect-[3/2] ui:overflow-hidden ui:rounded-md"
                    >
                      <img
                        src={photo.urls.regular}
                        alt={photo.alt_description}
                        class="ui:h-full ui:w-full ui:object-cover ui:transition-opacity ui:group-hover:opacity-80"
                      />
                    </button>
                    {#if photo.user?.name}
                      <p class="ui:mt-1 ui:truncate ui:text-center ui:text-xs ui:font-light ui:text-muted-foreground">
                        {labels.photoBy}
                        <a
                          href="https://unsplash.com/@{photo.user.username}"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="ui:hover:text-primary ui:underline">{photo.user.name}</a
                        >
                      </p>
                    {/if}
                  </div>
                {/each}
              </div>
            {:else if !isSearching}
              <p class="ui:py-7 ui:text-center ui:text-sm ui:text-muted-foreground">{labels.searchPrompt}</p>
            {/if}
          </div>
        </Tabs.Content>
      {/if}

      <Tabs.Content value="link" class="ui:flex ui:min-h-0 ui:flex-col">
        <div class="ui:flex ui:flex-1 ui:flex-col ui:gap-3 ui:p-1">
          <InputField bind:value={imageUrl} placeholder={labels.linkPlaceholder} />
          <Button type="button" onclick={handleUrlInsert} class="ui:mt-auto ui:self-start">{labels.insert}</Button>
        </div>
      </Tabs.Content>
    </Tabs.Root>
  </div>
</MediaModal>
