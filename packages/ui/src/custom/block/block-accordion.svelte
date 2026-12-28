<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { tick, type Snippet } from 'svelte';
  import * as Accordion from '../../base/accordion';
  import { Button } from '../../base/button';
  import { cn } from '../../tools';
  import { blockFrameClass } from './block-frame';
  import InlineText from './block-inline-text.svelte';
  import { selectElementText } from './select-element-text';
  import type { AccordionBlockItem, AccordionBlockLabels } from './types';

  interface Props {
    items: AccordionBlockItem[];
    editable?: boolean;
    maxItems?: number;
    titleMaxLength?: number;
    bodyMaxLength?: number;
    labels: AccordionBlockLabels;
    testId?: string;
    content?: Snippet<[string]>;
    onTitleInput?: (itemId: string, title: string) => void;
    onBodyInput?: (itemId: string, body: string) => void;
    onAddItem?: () => void;
    onRemoveItem?: (itemId: string) => void;
  }

  let {
    items,
    editable = false,
    maxItems = 20,
    titleMaxLength,
    bodyMaxLength,
    labels,
    testId,
    content,
    onTitleInput,
    onBodyInput,
    onAddItem,
    onRemoveItem
  }: Props = $props();

  function getInitialOpenIds(): string[] {
    return editable && items.length > 0 ? [items[0].id] : [];
  }

  let openIds = $state<string[]>(getInitialOpenIds());
  const titleRefs = $state<Record<string, HTMLElement | null | undefined>>({});

  const canAddItem = $derived(items.length < maxItems);
  const canRemoveItem = $derived(items.length > 1);

  async function addItem() {
    const knownIds = new Set(items.map((item) => item.id));
    onAddItem?.();
    await tick();

    const added = items.find((item) => !knownIds.has(item.id));
    if (!added) return;

    openIds = [...openIds, added.id];
    await tick();

    const title = titleRefs[added.id];
    if (!title) return;

    title.focus();
    selectElementText(title);
  }

  function partTestId(part: string): string | undefined {
    return testId ? `${testId}-${part}` : undefined;
  }

  const titleClass = 'ui:text-[15px] ui:leading-[1.45] ui:font-semibold';
  const bodyClass = 'ui:m-0 ui:max-w-[64ch] ui:text-[15px] ui:leading-[1.65]';
  const editableTextClass =
    'ui:-mx-2 ui:-my-1 ui:px-2 ui:py-1 ui:hover:bg-accent ui:focus-visible:bg-accent ui:focus-visible:ring-0';
</script>

<div class="ui:flex ui:flex-col ui:gap-3" data-testid={testId}>
  <Accordion.Root type="multiple" bind:value={openIds} class={cn(blockFrameClass, 'ui:p-0 ui:max-[560px]:p-0')}>
    {#each items as item (item.id)}
      {@const isOpen = openIds.includes(item.id)}
      <Accordion.Item value={item.id} data-testid={partTestId(`item-${item.id}`)}>
        {#if editable}
          <div class="ui:flex ui:items-center ui:gap-2 ui:px-5 ui:max-[560px]:px-4">
            <div class="ui:min-w-0 ui:flex-1 ui:py-4">
              <InlineText
                tag="div"
                value={item.title}
                editable
                placeholder={labels.titlePlaceholder}
                maxLength={titleMaxLength}
                class={cn(titleClass, editableTextClass)}
                testId={partTestId('title')}
                bind:ref={titleRefs[item.id]}
                onInput={(title) => onTitleInput?.(item.id, title)}
              />
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              class="ui:text-muted-foreground ui:hover:text-destructive"
              aria-label={labels.removeItem}
              title={labels.removeItem}
              disabled={!canRemoveItem}
              testId={partTestId('remove')}
              onclick={() => onRemoveItem?.(item.id)}
            >
              <Trash2Icon />
            </Button>
            <Accordion.Trigger
              class="ui:hover:bg-accent ui:size-8 ui:flex-none ui:items-center ui:justify-center ui:p-0"
              aria-label={item.title || labels.untitledItem}
              data-testid={partTestId('toggle')}
            />
          </div>
        {:else}
          <Accordion.Trigger
            class={cn(titleClass, 'ui:px-5 ui:hover:no-underline ui:hover:text-primary ui:max-[560px]:px-4')}
            data-testid={partTestId('toggle')}
          >
            <span class="ui:min-w-0 ui:wrap-anywhere">{item.title || labels.untitledItem}</span>
          </Accordion.Trigger>
        {/if}

        <Accordion.Content class="ui:flex ui:flex-col ui:gap-4 ui:px-5 ui:pt-1 ui:pb-5 ui:max-[560px]:px-4">
          {#if editable || item.body}
            <InlineText
              tag="p"
              value={item.body}
              {editable}
              multiline
              placeholder={labels.bodyPlaceholder}
              maxLength={bodyMaxLength}
              class={cn(bodyClass, 'ui:wrap-anywhere', editable && editableTextClass)}
              testId={partTestId('body')}
              onInput={(body) => onBodyInput?.(item.id, body)}
            />
          {/if}
          {#if isOpen}
            {@render content?.(item.id)}
          {/if}
        </Accordion.Content>
      </Accordion.Item>
    {/each}
  </Accordion.Root>

  {#if editable && canAddItem}
    <Button variant="outline" size="sm" class="ui:self-center" testId={partTestId('add')} onclick={addItem}>
      <PlusIcon />
      {labels.addItem}
    </Button>
  {/if}
</div>
