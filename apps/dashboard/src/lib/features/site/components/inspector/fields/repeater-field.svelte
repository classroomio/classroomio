<script lang="ts">
  import { SvelteSet } from 'svelte/reactivity';
  import { Button } from '@cio/ui/base/button';
  import * as Collapsible from '@cio/ui/base/collapsible';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import type { SiteFieldDescriptor } from '@cio/ui/custom/site-builder';

  import { t } from '$lib/utils/functions/translations';
  import { createDefaultItem, getByPath, isFieldVisible } from '../inspector-utils';
  import SortableList from '../controls/sortable-list.svelte';
  import FieldRenderer from './field-renderer.svelte';

  type RepeaterItem = Record<string, unknown> & { id: string };

  interface Props {
    field: SiteFieldDescriptor;
    blockId: string;
    path: string;
    value: unknown;
    write: (path: string, value: unknown) => void;
  }

  let { field, blockId, path, value, write }: Props = $props();

  const openIds = new SvelteSet<string>();

  const items = $derived(Array.isArray(value) ? (value as RepeaterItem[]) : []);
  const itemFields = $derived(field.fields ?? []);
  const isFull = $derived(field.maxItems !== undefined && items.length >= field.maxItems);

  function getItemTitle(item: RepeaterItem, index: number): string {
    const label = field.itemLabelKey ? getByPath(item, field.itemLabelKey) : undefined;

    if (typeof label === 'string' && label.trim()) return label;

    return $t('site.inspector.repeater.item', { number: index + 1 });
  }

  function addItem() {
    const item = createDefaultItem(itemFields) as RepeaterItem;

    openIds.add(item.id);
    write(path, [...items, item]);
  }

  function removeItem(id: string) {
    openIds.delete(id);
    write(
      path,
      items.filter((item) => item.id !== id)
    );
  }

  function setOpen(id: string, isOpen: boolean) {
    if (isOpen) openIds.add(id);
    else openIds.delete(id);
  }
</script>

<div class="flex flex-col gap-2">
  <SortableList {items} onreorder={(reordered) => write(path, reordered)}>
    {#snippet row(item, index)}
      <Collapsible.Root open={openIds.has(item.id)} onOpenChange={(isOpen) => setOpen(item.id, isOpen)}>
        <div class="flex items-center gap-1">
          <Collapsible.Trigger
            class="flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-1.5 text-start text-sm font-medium"
          >
            <ChevronDownIcon class="size-4 shrink-0 transition-transform {openIds.has(item.id) ? '' : '-rotate-90'}" />
            <span class="truncate">{getItemTitle(item, index)}</span>
          </Collapsible.Trigger>
          <Button
            variant="secondary"
            size="icon-xs"
            aria-label={$t('site.inspector.remove')}
            title={$t('site.inspector.remove')}
            onclick={() => removeItem(item.id)}
          >
            <Trash2Icon />
          </Button>
        </div>

        <Collapsible.Content>
          <div class="flex flex-col gap-3 px-1 pt-2 pb-1">
            {#each itemFields as itemField (itemField.key)}
              {#if isFieldVisible(itemField, item)}
                <FieldRenderer field={itemField} scope={item} basePath={`${path}.${index}`} {blockId} {write} />
              {/if}
            {/each}
          </div>
        </Collapsible.Content>
      </Collapsible.Root>
    {/snippet}
  </SortableList>

  <div class="flex items-center justify-between gap-2">
    <Button variant="outline" size="sm" disabled={isFull} onclick={addItem}>
      <PlusIcon />
      {$t('site.inspector.repeater.add')}
    </Button>
    {#if field.maxItems !== undefined}
      <span class="ui:text-muted-foreground text-xs">{items.length}/{field.maxItems}</span>
    {/if}
  </div>
</div>
