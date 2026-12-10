<script lang="ts">
  import * as Block from '@cio/ui/custom/block';
  import {
    HTML_BLOCK_MAX_HEIGHT,
    HTML_BLOCK_MIN_HEIGHT,
    HTML_BLOCK_MIN_WIDTH,
    HTML_BLOCK_NAME_MAX_LENGTH
  } from '@cio/utils/validation/block';
  import { HtmlPageApi } from '../../api/html-page.svelte';
  import { getBlockEditHost } from '../../utils/block-host';
  import type { BlockEditProps } from '../../utils/types';
  import { getHtmlBlockLabels } from './html-labels';
  import { getHtmlContentUrl, getHtmlDownloadHref } from './html-utils';

  let { block, onDataChange, onDataCommit, onRequestSource }: BlockEditProps<'html'> = $props();

  const host = getBlockEditHost();
  const htmlPageApi = new HtmlPageApi();

  const contentUrl = $derived(getHtmlContentUrl(block.data));

  function handleResize(size: Block.HtmlBlockSize) {
    onDataChange({ ...block.data, width: size.width, height: size.height });
  }

  function handleImmediateInteractionChange(enabled: boolean) {
    onDataChange({ ...block.data, immediateInteraction: enabled });
  }

  async function handleRename(name: string) {
    const previous = block.data;
    const saved = await onDataCommit({ ...previous, name });
    if (!saved) return;

    const page = await htmlPageApi.rename(host, previous.assetId, { name });
    if (page) return;

    onDataChange(previous);
  }

  async function handleEditWithAi(prompt: string): Promise<boolean> {
    if (!('lessonId' in host)) return false;

    const page = await htmlPageApi.generate(host, { prompt, assetId: block.data.assetId });
    if (!page) return false;

    const nextData = { ...block.data, assetId: page.assetId, size: page.size, url: page.url };
    onDataChange(nextData);
    return true;
  }
</script>

<Block.Html
  src={contentUrl}
  downloadHref={getHtmlDownloadHref(contentUrl)}
  name={block.data.name}
  width={block.data.width}
  height={block.data.height}
  minWidth={HTML_BLOCK_MIN_WIDTH}
  minHeight={HTML_BLOCK_MIN_HEIGHT}
  maxHeight={HTML_BLOCK_MAX_HEIGHT}
  editable
  generating={htmlPageApi.isLoading}
  immediateInteraction={block.data.immediateInteraction}
  labels={getHtmlBlockLabels()}
  onResize={handleResize}
  nameMaxLength={HTML_BLOCK_NAME_MAX_LENGTH}
  onChange={onRequestSource}
  onRename={handleRename}
  onImmediateInteractionChange={handleImmediateInteractionChange}
  onEditWithAi={'lessonId' in host ? handleEditWithAi : undefined}
/>
