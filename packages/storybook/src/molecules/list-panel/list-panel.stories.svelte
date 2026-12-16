<script module lang="ts">
  import { defineMeta } from '@storybook/addon-svelte-csf';
  import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel';
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import VideoIcon from '@lucide/svelte/icons/video';
  import ImageIcon from '@lucide/svelte/icons/image';
  import Music2Icon from '@lucide/svelte/icons/music-2';
  import PackageIcon from '@lucide/svelte/icons/package';
  import FileIcon from '@lucide/svelte/icons/file';
  import { FIELDS } from './fields';

  const { Story } = defineMeta({
    title: 'Molecules/ListPanel',
    component: ListPanel,
    parameters: {
      layout: 'centered',
      controls: { include: FIELDS }
    },
    argTypes: {
      items: { control: false },
      panel: { control: false },
      footer: { control: false }
    },
    tags: ['autodocs']
  });
</script>

<script lang="ts">
  const mediaItems: ListPanelItem[] = [
    {
      value: 'video',
      label: 'Video',
      description: 'Upload from your computer, or link from YouTube, Vimeo or another site',
      icon: VideoIcon,
      keywords: ['youtube', 'vimeo', 'mp4']
    },
    {
      value: 'document',
      label: 'Document',
      description: 'PDF, Word, Excel, CSV and notebooks',
      icon: FileTextIcon,
      keywords: ['pdf', 'docx']
    }
  ];

  const manyItems: ListPanelItem[] = [
    ...mediaItems,
    { value: 'image', label: 'Image', description: 'JPG, PNG, WEBP and GIF', icon: ImageIcon },
    { value: 'audio', label: 'Audio', description: 'MP3 and WAV', icon: Music2Icon },
    { value: 'scorm', label: 'SCORM package', description: 'A zipped SCORM 1.2 or 2004 course', icon: PackageIcon },
    { value: 'other', label: 'Other file', description: 'Anything else', icon: FileIcon }
  ];

  const plainItems: ListPanelItem[] = [
    { value: 'first', label: 'First option' },
    { value: 'second', label: 'Second option' }
  ];

  let mediaValue = $state('video');
  let manyValue = $state('image');
  let plainValue = $state('first');
  let tallValue = $state('video');
  let searchingValue = $state('video');
  let searchingQuery = $state('pdf');
  let emptyValue = $state('video');
  let emptyQuery = $state('spreadsheet macro');
</script>

{#snippet samplePanel(item: ListPanelItem)}
  <div class="flex min-h-48 flex-col gap-2">
    <p class="text-lg font-semibold">{item.label}</p>
    <p class="ui:text-muted-foreground text-sm">
      {item.description ?? 'The panel for the selected item renders here.'}
    </p>
  </div>
{/snippet}

{#snippet tallPanel(item: ListPanelItem)}
  <div class="flex flex-col gap-3">
    <p class="text-lg font-semibold">{item.label}</p>
    {#each Array.from({ length: 12 }, (_, index) => index + 1) as row (row)}
      <p class="ui:text-muted-foreground rounded-lg border p-3 text-sm">Row {row} of a long panel</p>
    {/each}
  </div>
{/snippet}

{#snippet storageFooter()}
  <p class="ui:text-muted-foreground text-xs">Internal storage</p>
  <p class="text-sm font-semibold">2.48 GB used</p>
{/snippet}

<Story name="Media types with footer">
  {#snippet template()}
    <div class="w-[720px] max-w-full">
      <ListPanel
        items={mediaItems}
        bind:value={mediaValue}
        listLabel="Media types"
        searchPlaceholder="Search media types"
        emptyLabel="No media types match your search"
        panel={samplePanel}
        footer={storageFooter}
      />
      <p class="ui:text-muted-foreground mt-3 text-sm">Selected: {mediaValue}</p>
    </div>
  {/snippet}
</Story>

<Story name="Many items">
  {#snippet template()}
    <div class="w-[720px] max-w-full">
      <ListPanel
        items={manyItems}
        bind:value={manyValue}
        listLabel="Media types"
        searchPlaceholder="Search media types"
        emptyLabel="No media types match your search"
        panel={samplePanel}
        footer={storageFooter}
      />
    </div>
  {/snippet}
</Story>

<Story name="Search narrowing the list">
  {#snippet template()}
    <div class="w-[720px] max-w-full">
      <ListPanel
        items={manyItems}
        bind:value={searchingValue}
        bind:query={searchingQuery}
        listLabel="Media types"
        searchPlaceholder="Search media types"
        emptyLabel="No media types match your search"
        panel={samplePanel}
      />
    </div>
  {/snippet}
</Story>

<Story name="No search results">
  {#snippet template()}
    <div class="w-[720px] max-w-full">
      <ListPanel
        items={mediaItems}
        bind:value={emptyValue}
        bind:query={emptyQuery}
        listLabel="Media types"
        searchPlaceholder="Search media types"
        emptyLabel="No media types match your search"
        panel={samplePanel}
      />
    </div>
  {/snippet}
</Story>

<Story name="Fixed height with a scrolling panel">
  {#snippet template()}
    <div class="h-[420px] w-[720px] max-w-full">
      <ListPanel
        items={manyItems}
        bind:value={tallValue}
        listLabel="Media types"
        searchPlaceholder="Search media types"
        emptyLabel="No media types match your search"
        class="h-full"
        panel={tallPanel}
        footer={storageFooter}
      />
    </div>
  {/snippet}
</Story>

<Story name="Without icons or footer">
  {#snippet template()}
    <div class="w-[720px] max-w-full">
      <ListPanel
        items={plainItems}
        bind:value={plainValue}
        listLabel="Options"
        searchPlaceholder="Search options"
        emptyLabel="No options match your search"
        panel={samplePanel}
      />
    </div>
  {/snippet}
</Story>
