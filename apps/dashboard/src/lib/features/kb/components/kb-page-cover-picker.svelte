<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Tabs from '@cio/ui/base/tabs';
  import { Button } from '@cio/ui/base/button';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { KB_PAGE_COVER_CATEGORIES, KB_PAGE_COVERS, kbPageCoverUrl, type KbPageCover } from '../utils/kb-page-covers';
  import KbPageCoverUpload from './kb-page-cover-upload.svelte';

  interface Props {
    open?: boolean;
    currentUrl?: string | null;
    onSelect: (url: string) => void | Promise<void>;
    onRemove: () => void | Promise<void>;
  }

  let { open = $bindable(false), currentUrl = null, onSelect, onRemove }: Props = $props();

  let showUpload = $state(false);
  let activeCategory = $state<string>('all');

  const visibleCovers = $derived(
    activeCategory === 'all' ? KB_PAGE_COVERS : KB_PAGE_COVERS.filter((cover) => cover.category === activeCategory)
  );

  async function choose(cover: KbPageCover) {
    open = false;
    await onSelect(kbPageCoverUrl(cover.id));
  }

  async function remove() {
    open = false;
    await onRemove();
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-3xl">
    <Dialog.Header>
      <Dialog.Title>{$t('kb.page.cover_picker.title')}</Dialog.Title>
      <Dialog.Description>{$t('kb.page.cover_picker.description')}</Dialog.Description>
    </Dialog.Header>

    <Tabs.Root value="gallery">
      <div class="flex items-center justify-between gap-3">
        <Tabs.List>
          <Tabs.Trigger value="gallery">{$t('kb.page.cover_picker.gallery')}</Tabs.Trigger>
          <Tabs.Trigger value="upload">{$t('kb.page.cover_picker.upload')}</Tabs.Trigger>
        </Tabs.List>

        {#if currentUrl}
          <Button variant="ghost" size="sm" onclick={remove}>{$t('kb.page.remove_cover')}</Button>
        {/if}
      </div>

      <Tabs.Content value="gallery" class="mt-3">
        <div class="mb-3 flex flex-wrap gap-1.5">
          {#each ['all', ...KB_PAGE_COVER_CATEGORIES] as category (category)}
            <button
              type="button"
              class={cn(
                'ui:hover:bg-muted rounded-full border px-3 py-1 text-xs transition-colors',
                activeCategory === category && 'ui:bg-foreground ui:text-background ui:hover:bg-foreground'
              )}
              onclick={() => (activeCategory = category)}
            >
              {$t(`kb.page.cover_picker.categories.${category}`)}
            </button>
          {/each}
        </div>

        <div class="grid max-h-[22rem] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3">
          {#each visibleCovers as cover (cover.id)}
            {@const url = kbPageCoverUrl(cover.id)}
            <button
              type="button"
              class="group relative aspect-[16/6] overflow-hidden rounded-lg border"
              title={cover.label}
              onclick={() => choose(cover)}
            >
              <img
                src={kbPageCoverUrl(cover.id, 640)}
                alt={cover.label}
                loading="lazy"
                class="size-full object-cover transition-transform duration-300 group-hover:scale-105"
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
      </Tabs.Content>

      <Tabs.Content value="upload" class="mt-3">
        <Button variant="secondary" onclick={() => (showUpload = true)}>{$t('kb.page.add_cover')}</Button>
      </Tabs.Content>
    </Tabs.Root>
  </Dialog.Content>
</Dialog.Root>

<KbPageCoverUpload
  bind:open={showUpload}
  onUploaded={async (url) => {
    open = false;
    await onSelect(url);
  }}
/>
