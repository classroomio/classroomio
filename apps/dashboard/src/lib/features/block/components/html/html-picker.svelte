<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import { HTML_BLOCK_NAME_MAX_LENGTH, HTML_PAGE_MAX_BYTES } from '@cio/utils/validation/block';
  import { snackbar } from '$features/ui/snackbar/store';
  import { isLimitReachedError } from '$features/ui/utils/limit-reached-utils';
  import { HtmlPageApi } from '../../api/html-page.svelte';
  import { getBlockEditHost } from '../../utils/block-host';
  import type { OrganizationAsset } from '$features/media/utils';
  import type { BlockPickerProps, HtmlPage } from '../../utils/types';
  import HtmlLibraryList from './html-library-list.svelte';
  import { getHtmlSourceDialogLabels } from './html-labels';
  import { getHtmlTemplates } from './html-utils';

  let { open, onPick, onClose }: BlockPickerProps<'html'> = $props();

  const host = getBlockEditHost();
  const htmlPageApi = new HtmlPageApi();
  let dismissed = false;

  function pick(page: HtmlPage | null) {
    if (dismissed) return;

    if (!page) {
      if (htmlPageApi.lastError && isLimitReachedError(htmlPageApi.lastError)) onClose();

      return;
    }

    onPick([page]);
    onClose();
  }

  async function store(name: string, html: string) {
    if (new Blob([html]).size > HTML_PAGE_MAX_BYTES) {
      snackbar.error('course.navItem.lessons.materials.blocks.html.too_large');
      return;
    }

    pick(await htmlPageApi.create(host, { name, html }));
  }

  async function handleFile(file: File) {
    const html = (await file.text()).trim();
    if (!html) {
      snackbar.error('course.navItem.lessons.materials.blocks.html.empty_file');
      return;
    }

    await store(file.name.slice(0, HTML_BLOCK_NAME_MAX_LENGTH), html);
  }

  async function handleLibrarySelect(asset: OrganizationAsset) {
    pick(await htmlPageApi.get(host, asset.id));
  }

  async function handleGenerate(prompt: string) {
    if (!('lessonId' in host)) return;

    pick(await htmlPageApi.generate(host, { prompt }));
  }

  function handleOpenChange(isOpen: boolean) {
    if (isOpen) return;

    dismissed = true;
    onClose();
  }
</script>

{#snippet library()}
  <HtmlLibraryList onSelect={(asset) => void handleLibrarySelect(asset)} />
{/snippet}

<Block.HtmlSourceDialog
  bind:open={() => open, handleOpenChange}
  templates={getHtmlTemplates()}
  labels={getHtmlSourceDialogLabels()}
  generating={htmlPageApi.isLoading}
  {library}
  onFile={(file) => void handleFile(file)}
  onGenerate={'lessonId' in host ? (prompt) => void handleGenerate(prompt) : undefined}
  onCode={(html) => void store('page.html', html)}
/>
