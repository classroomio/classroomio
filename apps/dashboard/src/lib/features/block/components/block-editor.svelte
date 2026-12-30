<script lang="ts">
  import { fade } from 'svelte/transition';
  import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
  import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import * as Block from '@cio/ui/custom/block';
  import {
    isBlockType,
    type TBlockDataByType,
    type TBlockType,
    type TVideoBlockData
  } from '@cio/utils/validation/block';
  import type { TLocale } from '@cio/db/types';
  import { t } from '$lib/utils/functions/translations';
  import type { BlockListApi } from '../api/block-list.svelte';
  import { setBlockEditHost } from '../utils/block-host';
  import { getCatalogBlockChoices, getDockBlockChoices } from '../utils/block-choices';
  import { lockedBlockTypes, openUpgradeForLockedBlock } from '../utils/block-locks';
  import { blockTypeLabelKey } from '../utils/block-labels';
  import { getBlockContent, getBlockHeadline, toBlockViewModel } from '../utils/block-list-utils';
  import { getBlockEditor } from '../utils/block-edit-registry';
  import type { BlockEditHost, BlockOf, BlockRecord } from '../utils/types';
  import { onMount, tick } from 'svelte';
  import { get } from 'svelte/store';
  import { browser } from '$app/environment';
  import { pendingBlockAdd } from '../utils/pending-block-add';
  import { isAiPromptShortcut, getAiShortcut, requestAiPrompt } from '../utils/ai-prompt-request';
  import BlockAddRow from './block-add-row.svelte';
  import BlockEmptyAdd from './block-empty-add.svelte';
  import ImagePicker from './image/image-picker.svelte';
  import VideoPicker from './video/video-picker.svelte';

  interface Props {
    api: BlockListApi;
    locale: TLocale;
    host: BlockEditHost;
    spacingClass?: string;
  }

  let { api, locale, host, spacingClass }: Props = $props();

  setBlockEditHost(() => host);

  const DRAG_HINT_KEY = 'classroomio:lesson-block-drag-hint-dismissed';

  const isMac = $derived(browser && /Mac|iPhone|iPad|iPod/.test(navigator.platform));

  function handleWindowKeydown(event: KeyboardEvent) {
    if (!isAiPromptShortcut(event)) return;

    event.preventDefault();
    requestAiPrompt();
  }

  interface PickerRequest {
    type: TBlockType;
    index: number;
    replaceBlockId?: string;
  }

  let picker = $state<PickerRequest | null>(null);

  const Picker = $derived(picker ? getBlockEditor(picker.type).picker : undefined);

  let resolveImageRequest = $state<((url: string | null) => void) | null>(null);

  function requestImage(): Promise<string | null> {
    resolveImageRequest?.(null);

    return new Promise((resolve) => {
      resolveImageRequest = resolve;
    });
  }

  let resolveVideoRequest = $state<((video: TVideoBlockData | null) => void) | null>(null);

  function requestVideo(): Promise<TVideoBlockData | null> {
    resolveVideoRequest?.(null);

    return new Promise((resolve) => {
      resolveVideoRequest = resolve;
    });
  }

  function settleVideoRequest(video: TVideoBlockData | null) {
    const resolve = resolveVideoRequest;
    resolveVideoRequest = null;
    resolve?.(video);
  }

  function settleImageRequest(url: string | null) {
    const resolve = resolveImageRequest;
    resolveImageRequest = null;
    resolve?.(url);
  }

  function add(type: TBlockType, index: number) {
    const initial = getBlockEditor(type).createInitial();
    if (initial) {
      void api.insert(type, index, initial, locale);
      return;
    }

    picker = { type, index };
  }

  onMount(() => {
    const pending = get(pendingBlockAdd);
    if (!pending) return;

    pendingBlockAdd.set(null);
    if (pending === 'ai') {
      void tick().then(requestAiPrompt);
      return;
    }

    add(pending, api.blocks.length);
  });

  function handleAdd(type: string, index: number) {
    if (!isBlockType(type)) return;
    if (openUpgradeForLockedBlock(type, $lockedBlockTypes)) return;

    add(type, index);
  }

  async function handlePick(items: TBlockDataByType[TBlockType][]) {
    const request = picker;
    if (!request) return;

    const [first, ...rest] = items;
    let index = request.index;

    if (request.replaceBlockId && first) {
      await api.updateData(request.replaceBlockId, first);
      index = api.blocks.findIndex((block) => block.id === request.replaceBlockId) + 1;
    }

    const toInsert = request.replaceBlockId ? rest : items;
    for (const data of toInsert) {
      await api.insert(request.type, index, { data }, locale);
      index += 1;
    }

    if (picker === request) picker = { type: request.type, index };
  }

  async function handlePickVideoMaker(data: TBlockDataByType['lesson_video']) {
    const request = picker;
    if (!request) return;

    const record = await api.insert('lesson_video', request.index, { data }, locale);
    if (!record) return;

    const isReplaced = !request.replaceBlockId || (await api.remove(request.replaceBlockId));
    if (!isReplaced) await api.remove(record.id);
    if (isReplaced && picker === request) picker = null;
    await api.refresh();
  }

  function requestSource(block: BlockRecord) {
    picker = {
      type: block.type,
      index: api.blocks.indexOf(block),
      replaceBlockId: block.id
    };
  }

  function menuItems(block: BlockRecord, index: number, total: number): Block.BlockShellMenuItem[] {
    return [
      {
        label: t.get('course.navItem.lessons.materials.blocks.move_up'),
        icon: ArrowUpIcon,
        disabled: index === 0,
        onSelect: () => void api.move(block.id, -1)
      },
      {
        label: t.get('course.navItem.lessons.materials.blocks.move_down'),
        icon: ArrowDownIcon,
        disabled: index === total - 1,
        onSelect: () => void api.move(block.id, 1)
      },
      {
        label: t.get('course.navItem.lessons.materials.blocks.remove'),
        icon: Trash2Icon,
        destructive: true,
        onSelect: () => void api.remove(block.id)
      }
    ];
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<Block.List
  items={api.blocks}
  editable
  {spacingClass}
  addChoices={getDockBlockChoices($lockedBlockTypes)}
  addMoreChoices={getCatalogBlockChoices($lockedBlockTypes)}
  addMoreLabel={t.get('course.navItem.lessons.materials.blocks.all_blocks')}
  addSearchLabel={t.get('course.navItem.lessons.materials.blocks.search_blocks')}
  addNoResultsLabel={t.get('course.navItem.lessons.materials.blocks.no_blocks_found')}
  addComingSoonLabel={t.get('course.navItem.lessons.materials.blocks.coming_soon')}
  addLabel={t.get('course.navItem.lessons.materials.blocks.add_content')}
  addAiLabel={t.get('course.navItem.lessons.materials.blocks.ask_ai_instead')}
  addAiShortcut={getAiShortcut(isMac)}
  addNewLabel={t.get('course.navItem.lessons.materials.blocks.new_badge')}
  gapTestId="block-gap-add"
  emptyTitle={t.get('course.navItem.lessons.materials.blocks.empty_title')}
  emptyDescription={t.get('course.navItem.lessons.materials.blocks.empty_description')}
  emptyMachineHeading={t.get('course.navItem.lessons.add_content_options.lesson_title').toLocaleUpperCase()}
  scrollRailLabel={t.get('course.navItem.lessons.materials.blocks.scroll_rail')}
  goToBlockLabel={(index) => t.get('course.navItem.lessons.materials.blocks.go_to_block', { index })}
  itemTitle={(block) => t.get(blockTypeLabelKey(block.type))}
  itemDescription={(block) => getBlockHeadline(toBlockViewModel(block, locale))}
  dragHintLabel={t.get('course.navItem.lessons.materials.blocks.drag_hint')}
  dismissHintLabel={t.get('course.navItem.lessons.materials.blocks.dismiss_hint')}
  storageKey={DRAG_HINT_KEY}
  highlightId={api.lastInsertedId}
  onAdd={handleAdd}
  onAddAi={requestAiPrompt}
  onReorder={(blocks) => void api.reorder(blocks)}
>
  {#snippet emptyAction()}
    <BlockEmptyAdd onSelect={(type) => add(type, 0)} />
  {/snippet}

  {#snippet renderItem({ item: block, index, total, highlighted })}
    {@const editor = getBlockEditor(block.type)}
    {@const Edit = editor.edit}
    <Block.Shell
      blockId={block.id}
      label={t.get(blockTypeLabelKey(block.type))}
      editable
      {highlighted}
      dragLabel={t.get('course.navItem.lessons.materials.blocks.drag')}
      actionsLabel={t.get('course.navItem.lessons.materials.blocks.actions')}
      menuItems={menuItems(block, index, total)}
    >
      <Edit
        block={block as BlockOf<TBlockType>}
        {index}
        {locale}
        content={getBlockContent(block, locale)}
        onDataChange={(data: Record<string, unknown>) => api.setData(block.id, data)}
        onDataCommit={(data: Record<string, unknown>) => api.commitData(block.id, data)}
        onContentChange={(content: string) => api.setContent(block.id, locale, content)}
        onRequestSource={editor.picker ? () => requestSource(block) : undefined}
        onRequestImage={requestImage}
        onRequestVideo={requestVideo}
        lessonVideoStudio={host.lessonVideoStudio}
      />
    </Block.Shell>
  {/snippet}
</Block.List>

{#if api.blocks.length > 0}
  <div
    class="pointer-events-none fixed right-0 bottom-4 left-0 z-50 flex justify-center md:right-[var(--side-panel-width,0px)] md:left-[var(--sidebar-width,0px)]"
    in:fade={{ duration: 150 }}
    out:fade={{ duration: 100 }}
  >
    <div class="pointer-events-auto rounded-xl">
      <BlockAddRow onSelect={(type) => add(type, api.blocks.length)} />
    </div>
  </div>
{/if}

{#if picker && Picker}
  <Picker
    open
    onPick={handlePick}
    onPickVideoMaker={host.lessonVideoStudio ? handlePickVideoMaker : undefined}
    onClose={() => (picker = null)}
  />
{/if}

{#if resolveImageRequest}
  <ImagePicker
    open
    onPick={(items) => settleImageRequest(items[0]?.url ?? null)}
    onClose={() => settleImageRequest(null)}
  />
{/if}

{#if resolveVideoRequest}
  <VideoPicker
    open
    single
    onPick={(items) => settleVideoRequest(items[0] ?? null)}
    onClose={() => settleVideoRequest(null)}
  />
{/if}
