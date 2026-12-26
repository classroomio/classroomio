<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import { Button } from '@cio/ui/base/button';
  import { ImageUploadModal } from '@cio/ui/custom/editor';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { uploadImage } from '$lib/utils/services/upload';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import { queryUnsplash, trackUnsplashDownload } from '$features/ui/upload-widget/utils';
  import { KB_PAGE_COVER_CATEGORIES, KB_PAGE_COVERS, kbPageCoverUrl } from '../utils/kb-page-covers';

  interface Props {
    open?: boolean;
    currentUrl?: string | null;
    onSelect: (url: string) => void | Promise<void>;
  }

  let { open = $bindable(false), currentUrl = null, onSelect }: Props = $props();

  const COVER_ASPECT = 3;
  const maxImageSize = getResolvedUploadLimits().landingImageBytes;

  let activeCategory = $state<string>('all');

  const visibleCovers = $derived(
    activeCategory === 'all' ? KB_PAGE_COVERS : KB_PAGE_COVERS.filter((cover) => cover.category === activeCategory)
  );

  /** Returns an empty URL on failure so the modal stays open without its own alert. */
  async function handleUpload(file: File): Promise<string> {
    if (file.size > maxImageSize) {
      snackbar.error('snackbar.landing_page_settings.error.file_size');
      return '';
    }

    try {
      return await uploadImage(file);
    } catch {
      snackbar.error('kb.page.cover_upload_error');
      return '';
    }
  }
</script>

{#snippet gallery({ select }: { select: (url: string) => void })}
  <div class="mb-3 flex flex-wrap gap-1.5">
    {#each ['all', ...KB_PAGE_COVER_CATEGORIES] as category (category)}
      <Button
        type="button"
        size="sm"
        variant={activeCategory === category ? 'secondary' : 'outline'}
        aria-pressed={activeCategory === category}
        onclick={() => (activeCategory = category)}
      >
        {$t(`kb.page.cover_picker.categories.${category}`)}
      </Button>
    {/each}
  </div>

  <div class="grid max-h-[24rem] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3 md:grid-cols-4">
    {#each visibleCovers as cover (cover.id)}
      {@const url = kbPageCoverUrl(cover.id)}
      <button
        type="button"
        class="group relative aspect-[16/7] overflow-hidden rounded-md border"
        title={cover.label}
        onclick={() => select(url)}
      >
        <img
          src={kbPageCoverUrl(cover.id, 640)}
          alt={cover.label}
          loading="lazy"
          class="size-full object-cover transition-opacity group-hover:opacity-80"
        />
        {#if currentUrl === url}
          <span class="bg-background/90 absolute top-2 right-2 rounded-full p-1">
            <CheckIcon size={12} />
          </span>
        {/if}
      </button>
    {/each}
  </div>

  <p class="ui:text-muted-foreground mt-3 text-xs">{$t('kb.page.cover_picker.credit')}</p>
{/snippet}

<ImageUploadModal
  bind:open
  title={$t('kb.page.cover_picker.title')}
  class="max-w-4xl!"
  initialTab="unsplash"
  unsplashLabel={$t('kb.page.cover_picker.gallery')}
  unsplashBrowse={gallery}
  cropAspect={COVER_ASPECT}
  maxFileSize={maxImageSize}
  onUnsupportedFile={() => snackbar.error('snackbar.landing_page_settings.error.file_size')}
  onImageUpload={handleUpload}
  onSearchUnsplash={queryUnsplash}
  onUnsplashSelect={trackUnsplashDownload}
  onImageSelect={(url) => void onSelect(url)}
/>
