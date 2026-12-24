<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { Button } from '@cio/ui/base/button';
  import * as Tabs from '@cio/ui/base/tabs';
  import { ImageUploadModal, type UnsplashPhoto } from '@cio/ui/custom/editor';
  import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel';
  import { MediaModal, MediaPanelHeader } from '@cio/ui/custom/media-modal';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import LibraryIcon from '@lucide/svelte/icons/library';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import VideoIcon from '@lucide/svelte/icons/video';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/MediaModal',
    component: MediaModal,
    parameters: {
      layout: 'centered',
      controls: { include: FIELDS }
    },
    argTypes: {
      children: { control: false },
      onOpenChange: { control: false }
    },
    tags: ['autodocs']
  });
</script>

<script lang="ts">
  const kinds: ListPanelItem[] = [
    {
      value: 'video',
      label: 'Video',
      description: 'Upload from your computer, or link from YouTube, Vimeo or another site',
      icon: VideoIcon
    },
    { value: 'document', label: 'Document', description: 'PDF, Word, Excel, CSV and notebooks', icon: FileTextIcon }
  ];

  const photos: UnsplashPhoto[] = [
    {
      id: 1,
      user: { name: 'Sample photographer', username: 'sample' },
      urls: { regular: 'https://placehold.co/600x400' },
      alt_description: 'Placeholder photo'
    }
  ];

  let singleOpen = $state(false);
  let wideOpen = $state(false);
  let lockedOpen = $state(false);
  let imageOpen = $state(false);
  let kind = $state('video');
  let tab = $state('upload');

  async function fakeUpload(): Promise<string> {
    return 'https://placehold.co/600x400';
  }

  async function fakeSearch(): Promise<UnsplashPhoto[]> {
    return photos;
  }
</script>

{#snippet tabbedPanel()}
  <div class="flex flex-col gap-5">
    <Tabs.Root bind:value={tab} class="gap-5">
      <Tabs.List class="h-auto justify-start">
        <Tabs.Trigger value="upload" class="flex-none px-3 py-1.5"><UploadIcon /> Upload</Tabs.Trigger>
        <Tabs.Trigger value="library" class="flex-none px-3 py-1.5"><LibraryIcon /> Library</Tabs.Trigger>
      </Tabs.List>
      <Tabs.Content value="upload">
        <div class="flex h-48 items-center justify-center rounded-lg border border-dashed">Drop zone</div>
      </Tabs.Content>
      <Tabs.Content value="library">
        <div class="flex h-48 items-center justify-center rounded-lg border">Library list</div>
      </Tabs.Content>
    </Tabs.Root>
  </div>
{/snippet}

{#snippet kindPanel(item: ListPanelItem)}
  <MediaPanelHeader title={item.label} subtitle={item.description} />
{/snippet}

<Story name="One kind, no sidebar">
  {#snippet template()}
    <Button onclick={() => (singleOpen = true)}>Open</Button>
    <MediaModal
      bind:open={singleOpen}
      title="Upload documents"
      subtitle="PDF, Word, Excel, CSV and notebooks · upload a file"
    >
      {@render tabbedPanel()}
    </MediaModal>
  {/snippet}
</Story>

<Story name="Several kinds with a sidebar">
  {#snippet template()}
    <Button onclick={() => (wideOpen = true)}>Open</Button>
    <MediaModal bind:open={wideOpen} wide title="Add media" description="Choose a type of media to add.">
      <ListPanel items={kinds} bind:value={kind} listLabel="Media types" class="md:h-full" panel={kindPanel} />
    </MediaModal>
  {/snippet}
</Story>

<Story name="Locked while uploading">
  {#snippet template()}
    <Button onclick={() => (lockedOpen = true)}>Open</Button>
    <MediaModal
      bind:open={lockedOpen}
      locked
      title="Add video"
      subtitle="No close button, Escape or outside click while locked"
    >
      <div class="flex flex-col gap-4">
        <Button variant="outline" class="w-fit" onclick={() => (lockedOpen = false)}>Finish</Button>
      </div>
    </MediaModal>
  {/snippet}
</Story>

<Story name="Header without subtitle">
  {#snippet template()}
    <MediaPanelHeader title="Image" />
  {/snippet}
</Story>

<Story name="Image dialog">
  {#snippet template()}
    <Button onclick={() => (imageOpen = true)}>Open</Button>
    <ImageUploadModal bind:open={imageOpen} onImageUpload={fakeUpload} onSearchUnsplash={fakeSearch} />
  {/snippet}
</Story>
