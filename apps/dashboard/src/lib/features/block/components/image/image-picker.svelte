<script lang="ts">
  import { ImageUploadModal, type UnsplashPhoto } from '@cio/ui/custom/editor';
  import { uploadImage } from '$lib/utils/services/upload';
  import { queryUnsplash } from '$features/ui/upload-widget/utils';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import type { ImagePickerProps } from '../../utils/types';
  import ImageLibraryList from './image-library-list.svelte';

  let { open, onPick, onClose, ...dialogProps }: ImagePickerProps = $props();

  /** Returns an empty URL on failure so the modal stays open without its own alert. */
  async function handleUpload(file: File): Promise<string> {
    try {
      return await uploadImage(file);
    } catch {
      snackbar.error('course.navItem.lessons.materials.blocks.image.upload_error');
      return '';
    }
  }

  function handleSelect(url: string, photo?: UnsplashPhoto) {
    onPick([{ url }], photo);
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
  libraryLabel={$t('course.navItem.lessons.materials.blocks.image.library_tab')}
  onImageUpload={handleUpload}
  onSearchUnsplash={queryUnsplash}
  onImageSelect={handleSelect}
  {...dialogProps}
/>
