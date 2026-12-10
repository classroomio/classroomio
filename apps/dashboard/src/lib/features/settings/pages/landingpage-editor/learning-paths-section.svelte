<script lang="ts">
  import { dndzone } from 'svelte-dnd-action';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import ImageOffIcon from '@lucide/svelte/icons/image-off';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import XIcon from '@lucide/svelte/icons/x';
  import { page } from '$app/state';

  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import * as Field from '@cio/ui/base/field';
  import * as Popover from '@cio/ui/base/popover';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import { Input } from '@cio/ui/base/input';
  import { Button } from '@cio/ui/base/button';
  import { FEATURED_LEARNING_PATH_LIMIT } from '@cio/utils/validation/learning-path';
  import { orgApi } from '$features/org/api/org.svelte';
  import type { OrgPublicLearningPaths } from '$features/org/utils/types';

  interface OrderedPathItem {
    id: string;
    name: string;
    coverImage: string;
  }

  interface Props {
    markDirty?: () => void;
    registerSaveHandler?: (fn: (() => Promise<boolean> | void) | null) => void;
  }

  let { markDirty, registerSaveHandler }: Props = $props();

  type DndEvent = CustomEvent<{ items: OrderedPathItem[] }>;

  const FLIP_DURATION_MS = 200;

  let publishedPaths = $state<OrgPublicLearningPaths>([]);
  let selectedPaths = $state<OrderedPathItem[]>([]);
  let isLoadingPaths = $state(false);
  let hasLoadFailed = $state(false);
  let loadedSiteName = $state<string | null>(null);
  let hasSelectionChanged = $state(false);

  let popoverOpen = $state(false);
  let searchQuery = $state('');

  let itemsBeforeDrag: OrderedPathItem[] = [];

  const siteName = $derived($currentOrg.siteName || page.params.slug || '');

  const pathItems = $derived(publishedPaths.map(toOrderedItem));

  const filteredPaths = $derived.by(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return pathItems;

    return pathItems.filter((path) => path.name.toLowerCase().includes(query));
  });

  const isAtLimit = $derived(selectedPaths.length >= FEATURED_LEARNING_PATH_LIMIT);

  $effect(() => {
    registerSaveHandler?.(persistSelection);
    return () => registerSaveHandler?.(null);
  });

  $effect(() => {
    if (!siteName || loadedSiteName === siteName) return;

    loadedSiteName = siteName;
    void loadPublishedPaths();
  });

  function toOrderedItem(path: OrgPublicLearningPaths[number]): OrderedPathItem {
    return { id: path.id, name: path.name, coverImage: path.coverImage ?? '' };
  }

  function isSelected(pathId: string) {
    return selectedPaths.some((path) => path.id === pathId);
  }

  async function loadPublishedPaths() {
    isLoadingPaths = true;
    hasLoadFailed = false;

    try {
      const paths = await orgApi.listPublishedLearningPathsForOrdering(siteName);
      publishedPaths = paths;
      selectedPaths = paths
        .filter((path) => typeof path.displayOrder === 'number')
        .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
        .map(toOrderedItem);
    } catch {
      hasLoadFailed = true;
    } finally {
      isLoadingPaths = false;
    }
  }

  function updatePreview() {
    if (!publishedPaths.length) return;

    const selectedIds = selectedPaths.map((path) => path.id);
    const featured = selectedIds
      .map((id, index) => {
        const path = publishedPaths.find((candidate) => candidate.id === id);
        return path ? { ...path, displayOrder: index } : null;
      })
      .filter((path) => path !== null);
    const others = publishedPaths
      .filter((path) => !selectedIds.includes(path.id))
      .map((path) => ({ ...path, displayOrder: null }));
    const landingPaths = [...featured, ...others];

    orgApi.publicLearningPaths = landingPaths.slice(0, FEATURED_LEARNING_PATH_LIMIT);
    orgApi.hasMorePublicLearningPaths = landingPaths.length > FEATURED_LEARNING_PATH_LIMIT;
  }

  function recordChange() {
    updatePreview();
    hasSelectionChanged = true;
    markDirty?.();
  }

  function handlePopoverOpenChange(isOpen: boolean) {
    popoverOpen = isOpen;

    if (!isOpen) {
      searchQuery = '';
    }
  }

  function togglePath(pathId: string, checked: boolean) {
    if (!checked) {
      removePath(pathId);
      return;
    }

    if (isAtLimit || isSelected(pathId)) return;

    const path = pathItems.find((candidate) => candidate.id === pathId);
    if (!path) return;

    selectedPaths = [...selectedPaths, path];
    recordChange();
  }

  function removePath(pathId: string) {
    selectedPaths = selectedPaths.filter((path) => path.id !== pathId);
    recordChange();
  }

  function handleDndConsider(event: DndEvent) {
    if (!itemsBeforeDrag.length) {
      itemsBeforeDrag = [...selectedPaths];
    }
    selectedPaths = event.detail.items;
  }

  function handleDndFinalize(event: DndEvent) {
    const nextItems = event.detail.items;
    const orderChanged = itemsBeforeDrag.some((item, index) => nextItems[index]?.id !== item.id);

    itemsBeforeDrag = [];
    selectedPaths = nextItems;

    if (!orderChanged) return;

    recordChange();
  }

  async function persistSelection(): Promise<boolean> {
    if (!hasSelectionChanged) return true;

    const orders = selectedPaths.map((path, order) => ({ id: path.id, order }));
    const result = await orgApi.reorderPublishedLearningPaths(orders);
    if (!result) return false;

    hasSelectionChanged = false;
    void orgApi.refreshPublicLearningPaths(siteName);
    return true;
  }
</script>

<Field.Group class="space-y-6">
  <Field.Set>
    <div class="flex items-center justify-between">
      <Field.Legend>{$t('settings.landing_page.editor.sections.learning_paths')}</Field.Legend>

      <Popover.Root open={popoverOpen} onOpenChange={handlePopoverOpenChange}>
        <Popover.Trigger>
          {#snippet child({ props })}
            <Button {...props} variant="secondary" testId="landing-learning-paths-add">
              <PlusIcon size={14} />
              {$t('settings.landing_page.editor.learning_paths.add_button')}
            </Button>
          {/snippet}
        </Popover.Trigger>

        <Popover.Content align="end" class="w-80 p-0!">
          <div class="border-b px-4 py-3">
            <p class="text-sm font-semibold">
              {$t('settings.landing_page.editor.learning_paths.popover_title')}
              <span class="ui:text-muted-foreground font-normal">
                ({selectedPaths.length}/{FEATURED_LEARNING_PATH_LIMIT})
              </span>
            </p>
          </div>

          <div class="px-4 py-2">
            <Input
              bind:value={searchQuery}
              placeholder={$t('settings.landing_page.editor.learning_paths.search_placeholder')}
              class="h-8 text-xs"
            />
          </div>

          <div class="max-h-64 overflow-y-auto px-4 py-2">
            {#if pathItems.length === 0}
              <p class="ui:text-muted-foreground py-4 text-center text-xs">
                {$t('settings.landing_page.editor.learning_paths.popover_empty')}
              </p>
            {:else if filteredPaths.length === 0}
              <p class="ui:text-muted-foreground py-4 text-center text-xs">
                {$t('settings.landing_page.editor.learning_paths.search_no_results')}
              </p>
            {:else}
              {#each filteredPaths as path (path.id)}
                {@const isChecked = isSelected(path.id)}
                <label class="ui:hover:bg-muted flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-1.5">
                  <span class="line-clamp-2 min-w-0 flex-1 text-sm">{path.name}</span>
                  <Checkbox
                    checked={isChecked}
                    disabled={!isChecked && isAtLimit}
                    onCheckedChange={(checked) => togglePath(path.id, checked === true)}
                  />
                </label>
              {/each}
            {/if}
          </div>
        </Popover.Content>
      </Popover.Root>
    </div>

    <Field.Description>{$t('settings.landing_page.editor.sections.learning_paths_desc')}</Field.Description>

    <div class="space-y-3">
      <p class="ui:text-muted-foreground text-xs">
        {$t('settings.landing_page.editor.learning_paths.drag_hint')}
      </p>

      {#if hasLoadFailed}
        <p class="ui:text-destructive text-sm">{$t('settings.landing_page.editor.learning_paths.load_failed')}</p>
      {:else if isLoadingPaths}
        {#each [0, 1, 2] as index (index)}
          <div class="ui:border-border flex animate-pulse items-center gap-3 rounded-md border px-3 py-2">
            <div class="ui:bg-muted size-10 shrink-0 rounded" aria-hidden="true"></div>
            <div class="ui:bg-muted h-4 w-1/2 rounded" aria-hidden="true"></div>
          </div>
        {/each}
      {:else if selectedPaths.length === 0}
        <p class="ui:text-muted-foreground text-sm">
          {$t('settings.landing_page.editor.learning_paths.empty')}
        </p>
      {:else}
        <div
          class="cursor-grab space-y-2 active:cursor-grabbing"
          use:dndzone={{
            items: selectedPaths,
            flipDurationMs: FLIP_DURATION_MS,
            dropTargetStyle: {
              border: '2px #1d4ed8 solid',
              'border-style': 'dashed'
            }
          }}
          onconsider={handleDndConsider}
          onfinalize={handleDndFinalize}
        >
          {#each selectedPaths as pathItem, index (pathItem.id)}
            <div
              class="ui:border-border ui:hover:bg-muted flex items-center gap-3 rounded-md border px-3 py-2 transition"
            >
              <span
                class="ui:bg-primary/10 ui:text-primary flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold"
              >
                {index + 1}
              </span>

              {#if pathItem.coverImage}
                <img src={pathItem.coverImage} alt="" class="size-10 shrink-0 rounded object-cover" loading="lazy" />
              {:else}
                <div
                  class="ui:text-muted-foreground ui:bg-muted flex size-10 shrink-0 items-center justify-center rounded"
                >
                  <ImageOffIcon size={16} />
                </div>
              {/if}

              <span class="line-clamp-2 min-w-0 flex-1 text-sm font-medium">{pathItem.name}</span>

              <Button
                variant="secondary"
                size="icon-sm"
                aria-label={$t('settings.landing_page.editor.learning_paths.remove', { name: pathItem.name })}
                onclick={() => removePath(pathItem.id)}
              >
                <XIcon size={14} />
              </Button>

              <GripVerticalIcon size={16} class="ui:text-muted-foreground shrink-0" />
            </div>
          {/each}
        </div>
      {/if}
    </div>
  </Field.Set>
</Field.Group>
