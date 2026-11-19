<script lang="ts">
  import { dragHandle, dragHandleZone, type DndEvent } from 'svelte-dnd-action';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import LockIcon from '@lucide/svelte/icons/lock';
  import LockOpenIcon from '@lucide/svelte/icons/lock-open';
  import MoveDownIcon from '@lucide/svelte/icons/arrow-down';
  import MoveUpIcon from '@lucide/svelte/icons/arrow-up';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { SvelteSet } from 'svelte/reactivity';
  import type { TSiteBlock, TSiteSection } from '@cio/utils/validation/site';
  import { Button } from '@cio/ui/base/button';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { SITE_BLOCK_COMPONENTS, SiteIcon } from '@cio/ui/custom/site-builder';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { toSiteBlockTranslationKey } from '../../utils/labels';
  import { isHiddenOnBreakpoint, replaceColumnBlocks, resolveLayerMoveTarget } from './utils/layer-tree';

  const session = getSiteEditorContext();
  const store = $derived(session.store!);

  let draftSections = $state.raw<TSiteSection[] | null>(null);
  const collapsedSectionIds = new SvelteSet<string>();

  const sections = $derived(draftSections ?? store.document.sections);
  const breakpointLabel = $derived($t(`site.rail.layers.device.${store.breakpoint}`));

  function handleSectionsConsider(event: CustomEvent<DndEvent<TSiteSection>>) {
    draftSections = event.detail.items;
  }

  function handleSectionsFinalize(event: CustomEvent<DndEvent<TSiteSection>>) {
    const movedId = event.detail.info.id;
    const target = resolveLayerMoveTarget(
      { kind: 'sections' },
      event.detail.items.map((section) => section.id),
      movedId
    );

    draftSections = null;

    if (target) store.move(movedId, target);
  }

  function handleColumnConsider(columnId: string, event: CustomEvent<DndEvent<TSiteBlock>>) {
    draftSections = replaceColumnBlocks(sections, columnId, event.detail.items);
  }

  function handleColumnFinalize(columnId: string, event: CustomEvent<DndEvent<TSiteBlock>>) {
    const movedId = event.detail.info.id;
    const target = resolveLayerMoveTarget(
      { kind: 'column', columnId },
      event.detail.items.map((block) => block.id),
      movedId
    );

    draftSections = null;

    if (target) store.move(movedId, target);
  }

  function toggleCollapsed(sectionId: string) {
    if (collapsedSectionIds.has(sectionId)) collapsedSectionIds.delete(sectionId);
    else collapsedSectionIds.add(sectionId);
  }

  function selectNode(id: string) {
    if (store.isLocked(id)) return;

    store.select(id);
  }

  function getBlockName(block: TSiteBlock): string {
    return $t(toSiteBlockTranslationKey(SITE_BLOCK_COMPONENTS[block.type].label));
  }
</script>

{#snippet rowActions(node: TSiteSection | TSiteBlock, name: string)}
  {@const isHidden = isHiddenOnBreakpoint(node, store.breakpoint)}
  {@const isOwnLocked = store.lockedIds.has(node.id)}
  {@const isInheritedLocked = !isOwnLocked && store.isLocked(node.id)}
  {@const hideLabel = isHidden
    ? $t('site.rail.layers.show_on', { device: breakpointLabel })
    : $t('site.rail.layers.hide_on', { device: breakpointLabel })}
  {@const lockLabel = isOwnLocked ? $t('site.rail.layers.unlock') : $t('site.rail.layers.lock')}

  <div class="ml-auto flex shrink-0 items-center gap-0.5">
    <Button
      variant="secondary"
      size="icon-xs"
      class="ui:bg-transparent ui:shadow-none {isHidden
        ? ''
        : 'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100'}"
      title={hideLabel}
      aria-label={hideLabel}
      aria-pressed={isHidden}
      onclick={() => store.setHidden(node.id, !isHidden)}
    >
      {#if isHidden}
        <EyeOffIcon class="size-3.5" />
      {:else}
        <EyeIcon class="size-3.5" />
      {/if}
    </Button>

    <Button
      variant="secondary"
      size="icon-xs"
      class="ui:bg-transparent ui:shadow-none {isOwnLocked || isInheritedLocked
        ? ''
        : 'opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100'}"
      title={lockLabel}
      aria-label={lockLabel}
      aria-pressed={isOwnLocked}
      disabled={isInheritedLocked}
      onclick={() => store.toggleLock(node.id)}
    >
      {#if isOwnLocked || isInheritedLocked}
        <LockIcon class="size-3.5" />
      {:else}
        <LockOpenIcon class="size-3.5" />
      {/if}
    </Button>

    <DropdownMenu.Root>
      <DropdownMenu.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="secondary"
            size="icon-xs"
            class="ui:bg-transparent ui:shadow-none opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 data-[state=open]:opacity-100"
            title={$t('site.rail.layers.more_actions', { name })}
            aria-label={$t('site.rail.layers.more_actions', { name })}
          >
            <EllipsisIcon class="size-3.5" />
          </Button>
        {/snippet}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end">
        <DropdownMenu.Item disabled={isOwnLocked || isInheritedLocked} onclick={() => store.moveBy(node.id, -1)}>
          <MoveUpIcon class="size-4" />
          {$t('site.rail.layers.move_up')}
        </DropdownMenu.Item>
        <DropdownMenu.Item disabled={isOwnLocked || isInheritedLocked} onclick={() => store.moveBy(node.id, 1)}>
          <MoveDownIcon class="size-4" />
          {$t('site.rail.layers.move_down')}
        </DropdownMenu.Item>
        <DropdownMenu.Item disabled={isOwnLocked || isInheritedLocked} onclick={() => store.duplicateNodeById(node.id)}>
          <CopyIcon class="size-4" />
          {$t('site.rail.layers.duplicate')}
        </DropdownMenu.Item>
        <DropdownMenu.Separator />
        <DropdownMenu.Item
          variant="destructive"
          disabled={isOwnLocked || isInheritedLocked}
          onclick={() => store.deleteNodeById(node.id)}
        >
          <Trash2Icon class="size-4" />
          {$t('common.delete')}
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </div>
{/snippet}

<div class="flex min-h-0 flex-1 flex-col">
  <div class="flex items-center justify-between p-3 pb-2">
    <h2 class="text-sm font-semibold">{$t('site.rail.layers.heading')}</h2>
    <span class="ui:text-muted-foreground text-xs"
      >{$t('site.rail.layers.editing_on', { device: breakpointLabel })}</span
    >
  </div>

  <div class="min-h-0 flex-1 overflow-y-auto px-2 pb-4">
    {#if sections.length === 0}
      <div class="ui:text-muted-foreground px-2 py-10 text-center text-sm">
        <p class="text-foreground font-medium">{$t('site.rail.layers.empty_title')}</p>
        <p class="mt-1">{$t('site.rail.layers.empty_description')}</p>
      </div>
    {:else}
      <div
        class="flex flex-col gap-1"
        use:dragHandleZone={{
          items: sections,
          type: 'site-layer-section',
          flipDurationMs: 0,
          dropTargetStyle: { outline: '2px solid var(--color-primary)' }
        }}
        onconsider={handleSectionsConsider}
        onfinalize={handleSectionsFinalize}
      >
        {#each sections as section, sectionIndex (section.id)}
          {@const sectionName = $t('site.rail.layers.section', { index: sectionIndex + 1 })}
          {@const isOpen = !collapsedSectionIds.has(section.id)}
          {@const isSectionLocked = store.isLocked(section.id)}
          <div class="ui:bg-background rounded-md">
            <div
              role="group"
              class="group/row flex items-center gap-1 rounded-md py-0.5 pr-1 pl-1 {store.selectedId === section.id
                ? 'ui:bg-accent'
                : 'ui:hover:bg-accent/50'} {isHiddenOnBreakpoint(section, store.breakpoint) ? 'opacity-60' : ''}"
              onmouseenter={() => store.hover(section.id)}
              onmouseleave={() => store.hover(null)}
            >
              {#if isSectionLocked}
                <span class="size-4 shrink-0"></span>
              {:else}
                <span
                  use:dragHandle
                  role="button"
                  tabindex="0"
                  class="ui:text-muted-foreground flex size-4 shrink-0 cursor-grab items-center justify-center"
                  aria-label={$t('site.rail.layers.drag', { name: sectionName })}
                >
                  <GripVerticalIcon class="size-3.5" />
                </span>
              {/if}

              <button
                type="button"
                class="ui:text-muted-foreground ui:hover:text-foreground flex size-5 shrink-0 items-center justify-center rounded-sm"
                aria-expanded={isOpen}
                aria-label={isOpen
                  ? $t('site.rail.layers.collapse', { name: sectionName })
                  : $t('site.rail.layers.expand', { name: sectionName })}
                onclick={() => toggleCollapsed(section.id)}
              >
                {#if isOpen}
                  <ChevronDownIcon class="size-3.5" />
                {:else}
                  <ChevronRightIcon class="size-3.5" />
                {/if}
              </button>

              <button
                type="button"
                class="ui:focus-visible:ring-ring min-w-0 flex-1 truncate rounded-sm py-1 text-left text-sm font-medium outline-none focus-visible:ring-2"
                aria-current={store.selectedId === section.id}
                onclick={() => selectNode(section.id)}
              >
                {sectionName}
              </button>

              {@render rowActions(section, sectionName)}
            </div>

            {#if isOpen}
              <div class="ml-4 flex flex-col gap-0.5 border-l pl-1.5">
                {#each section.columns as column, columnIndex (column.id)}
                  {@const columnName = $t('site.rail.layers.column', { index: columnIndex + 1 })}
                  <div>
                    <button
                      type="button"
                      class="ui:text-muted-foreground flex w-full items-center rounded-sm px-1.5 py-1 text-left text-xs {store.selectedId ===
                      column.id
                        ? 'ui:bg-accent ui:text-foreground'
                        : 'ui:hover:bg-accent/50'}"
                      aria-current={store.selectedId === column.id}
                      onclick={() => selectNode(column.id)}
                      onmouseenter={() => store.hover(column.id)}
                      onmouseleave={() => store.hover(null)}
                    >
                      {columnName}
                    </button>

                    <div
                      class="ml-3 flex min-h-6 flex-col gap-0.5"
                      use:dragHandleZone={{
                        items: column.blocks,
                        type: 'site-layer-block',
                        flipDurationMs: 0,
                        dropTargetStyle: { outline: '2px solid var(--color-primary)' }
                      }}
                      onconsider={(event) => handleColumnConsider(column.id, event)}
                      onfinalize={(event) => handleColumnFinalize(column.id, event)}
                    >
                      {#each column.blocks as block (block.id)}
                        {@const blockName = getBlockName(block)}
                        {@const isBlockLocked = store.isLocked(block.id)}
                        <div
                          role="group"
                          class="group/row flex items-center gap-1 rounded-md py-0.5 pr-1 pl-1 {store.selectedId ===
                          block.id
                            ? 'ui:bg-accent'
                            : 'ui:hover:bg-accent/50'} {isHiddenOnBreakpoint(block, store.breakpoint)
                            ? 'opacity-60'
                            : ''}"
                          onmouseenter={() => store.hover(block.id)}
                          onmouseleave={() => store.hover(null)}
                        >
                          {#if isBlockLocked}
                            <span class="size-4 shrink-0"></span>
                          {:else}
                            <span
                              use:dragHandle
                              role="button"
                              tabindex="0"
                              class="ui:text-muted-foreground flex size-4 shrink-0 cursor-grab items-center justify-center"
                              aria-label={$t('site.rail.layers.drag', { name: blockName })}
                            >
                              <GripVerticalIcon class="size-3.5" />
                            </span>
                          {/if}

                          <button
                            type="button"
                            class="ui:focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-1.5 rounded-sm py-1 text-left text-sm outline-none focus-visible:ring-2"
                            aria-current={store.selectedId === block.id}
                            onclick={() => selectNode(block.id)}
                          >
                            <span class="ui:text-muted-foreground shrink-0">
                              <SiteIcon name={SITE_BLOCK_COMPONENTS[block.type].icon} class="size-3.5" />
                            </span>
                            <span class="truncate">{blockName}</span>
                          </button>

                          {@render rowActions(block, blockName)}
                        </div>
                      {/each}
                    </div>
                  </div>
                {/each}
              </div>
            {/if}
          </div>
        {/each}
      </div>
    {/if}
  </div>
</div>
