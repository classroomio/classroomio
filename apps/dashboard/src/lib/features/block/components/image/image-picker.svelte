<script lang="ts">
  import { ImageUploadModal } from '@cio/ui/custom/editor';
  import { uploadImage } from '$lib/utils/services/upload';
  import { buildImageUploadModalLabels, queryUnsplash } from '$features/ui/upload-widget/utils';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import type { BlockPickerProps } from '../../utils/types';
  import ImageLibraryList from './image-library-list.svelte';

  let { open, onPick, onClose }: BlockPickerProps<'image'> = $props();

  const labels = $derived(buildImageUploadModalLabels($t));

  /** Returns an empty URL on failure so the modal stays open without its own alert. */
  async function handleUpload(file: File): Promise<string> {
    try {
      return await uploadImage(file);
    } catch {
      snackbar.error('course.navItem.lessons.materials.blocks.image.upload_error');
      return '';
    }
  }

  function handleSelect(url: string) {
    onPick([{ url }]);
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) onClose();
  }
</script>

{#snippet library({ select }: { select: (url: string) => void })}
  <ImageLibraryList onSelect={select} />
{/snippet}

<ImageUploadModal
  bind:open={() => open, handleOpenChange}
  {library}
  onImageUpload={handleUpload}
  onSearchUnsplash={queryUnsplash}
  onImageSelect={handleSelect}
  {labels}
/>
