<script module lang="ts">
  import type { ImageBlockFit } from './types';

  const IMAGE_FIT_CLASSES: Record<ImageBlockFit, string> = {
    cover: 'ui:h-full ui:w-full ui:object-cover',
    contain: 'ui:bg-muted ui:h-full ui:w-full ui:object-contain',
    natural: 'ui:mx-auto ui:h-auto ui:w-auto ui:max-w-full ui:rounded-lg'
  };

  const ZOOM_TRIGGER_CLASSES: Record<ImageBlockFit, string> = {
    cover: 'ui:h-full ui:rounded-none ui:border-0 ui:bg-transparent',
    contain: 'ui:h-full ui:rounded-none ui:border-0 ui:bg-transparent',
    natural: 'ui:mx-auto ui:w-fit ui:max-w-full ui:rounded-lg ui:border-0 ui:bg-transparent'
  };

  const DEFAULT_LIGHTBOX_LABELS = {
    close: 'Close',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    previous: 'Previous image',
    next: 'Next image'
  };
</script>

<script lang="ts">
  import ImageIcon from '@lucide/svelte/icons/image';
  import Settings2Icon from '@lucide/svelte/icons/settings-2';
  import { Skeleton } from '../../base/skeleton';
  import { Button } from '../../base/button';
  import { IconButton } from '../icon-button';
  import { cn } from '../../tools';
  import { ImageLightbox, ZoomableImage, type ImageLightboxLabels } from '../image-lightbox';
  import ChangeButton from './block-change-button.svelte';
  import ImageSettingsDialog from './block-image-settings-dialog.svelte';
  import type { ImageBlockSettings } from './types';

  interface Props {
    url?: string;
    alt?: string;
    fit?: ImageBlockFit;
    editable?: boolean;
    uploadLabel?: string;
    changeLabel?: string;
    settingsLabel?: string;
    failedLabel?: string;
    titleLabel?: string;
    altLabel?: string;
    altPlaceholder?: string;
    fitLabel?: string;
    fitCoverLabel?: string;
    fitContainLabel?: string;
    fitNaturalLabel?: string;
    cancelLabel?: string;
    saveLabel?: string;
    enlargeLabel?: string;
    lightboxLabels?: ImageLightboxLabels;
    onChange?: () => void;
    onSaveSettings?: (settings: ImageBlockSettings) => void;
  }

  let {
    url,
    alt = '',
    fit = 'cover',
    editable = false,
    uploadLabel = 'Upload image',
    changeLabel = 'Change image',
    settingsLabel = 'Image settings',
    failedLabel = 'Image failed to load',
    titleLabel = 'Image settings',
    altLabel = 'Alt text',
    altPlaceholder = 'Describe the image for screen readers',
    fitLabel = 'Fit',
    fitCoverLabel = 'Cover',
    fitContainLabel = 'Contain',
    fitNaturalLabel = 'Original size',
    cancelLabel = 'Cancel',
    saveLabel = 'Save changes',
    enlargeLabel = 'Click to enlarge',
    lightboxLabels = DEFAULT_LIGHTBOX_LABELS,
    onChange,
    onSaveSettings
  }: Props = $props();

  let settingsOpen = $state(false);
  let lightboxOpen = $state(false);
  let loadedUrl = $state('');
  let failedUrl = $state('');

  const loading = $derived(!!url && loadedUrl !== url && failedUrl !== url);
  const failed = $derived(!!url && failedUrl === url);
  const showsNaturalShape = $derived(fit === 'natural' && !loading && !failed);
  const imageClass = $derived(IMAGE_FIT_CLASSES[fit]);

  function saveSettings(settings: ImageBlockSettings) {
    onSaveSettings?.(settings);
  }
</script>

<div class="ui:group/image ui:relative ui:w-full ui:overflow-hidden ui:rounded-lg">
  {#if url}
    <div class={cn('ui:relative ui:w-full ui:overflow-hidden', !showsNaturalShape && 'ui:aspect-video')}>
      {#if editable}
        <img
          src={url}
          {alt}
          class={cn('ui:block', imageClass, loading && 'ui:opacity-0')}
          onload={() => (loadedUrl = url)}
          onerror={() => (failedUrl = url)}
        />
      {:else}
        <ZoomableImage
          src={url}
          {alt}
          {enlargeLabel}
          class={cn(ZOOM_TRIGGER_CLASSES[fit], loading && 'ui:opacity-0')}
          {imageClass}
          onclick={() => (lightboxOpen = true)}
          onload={() => (loadedUrl = url)}
          onerror={() => (failedUrl = url)}
        />
      {/if}
      {#if loading}
        <Skeleton class="ui:absolute ui:inset-0 ui:h-full ui:w-full" />
      {:else if failed}
        <div class="ui:bg-muted ui:absolute ui:inset-0 ui:flex ui:items-center ui:justify-center">
          <p class="ui:text-muted-foreground ui:text-sm">{failedLabel}</p>
        </div>
      {/if}
    </div>
  {:else}
    <div class="ui:bg-muted ui:flex ui:w-full ui:flex-col ui:items-center ui:justify-center ui:gap-2 ui:aspect-video">
      <ImageIcon class="ui:text-muted-foreground ui:size-10" />
      {#if editable && onChange}
        <Button variant="outline" size="sm" onclick={onChange}>{uploadLabel}</Button>
      {/if}
    </div>
  {/if}

  {#if editable}
    <div
      class="ui:absolute ui:top-2 ui:right-2 ui:flex ui:items-center ui:gap-1 ui:opacity-100 ui:transition ui:focus-within:opacity-100 ui:sm:opacity-0 ui:sm:group-hover/image:opacity-100"
    >
      {#if onChange}
        <ChangeButton label={changeLabel} onclick={onChange} />
      {/if}
      <IconButton size="icon-sm" onclick={() => (settingsOpen = true)} tooltip={settingsLabel} tooltipSide="left">
        <Settings2Icon size={14} />
      </IconButton>
    </div>
  {/if}
</div>

<ImageSettingsDialog
  bind:open={settingsOpen}
  {alt}
  {fit}
  {titleLabel}
  {altLabel}
  {altPlaceholder}
  {fitLabel}
  {fitCoverLabel}
  {fitContainLabel}
  {fitNaturalLabel}
  {cancelLabel}
  {saveLabel}
  onSave={saveSettings}
/>

{#if url && !editable}
  <ImageLightbox images={[{ src: url, alt }]} labels={lightboxLabels} bind:open={lightboxOpen} />
{/if}
