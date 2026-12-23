<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Tabs as TabsPrimitive } from 'bits-ui';

  import { cn } from '../../tools';
  import type { ListPanelItem } from './types';

  interface Props {
    items: ListPanelItem[];
    value?: string;
    listLabel: string;
    class?: string;
    panel: Snippet<[item: ListPanelItem]>;
    footer?: Snippet;
  }

  let { items, value = $bindable(''), listLabel, class: className = '', panel, footer }: Props = $props();

  const selectedItem = $derived(items.find((item) => item.value === value) ?? items[0]);

  function selectItem(nextValue: string) {
    value = nextValue;
  }

  function handleItemKeydown(event: KeyboardEvent, itemValue: string) {
    if (event.key === 'Enter' || event.key === ' ') selectItem(itemValue);
  }
</script>

<TabsPrimitive.Root
  value={selectedItem?.value ?? ''}
  onValueChange={selectItem}
  orientation="vertical"
  data-slot="list-panel"
  class={cn(
    'ui:grid ui:min-h-0 ui:rounded-xl ui:border ui:border-dashed ui:md:grid-cols-[15rem_minmax(0,1fr)]',
    className
  )}
>
  <div class="ui:flex ui:min-h-0 ui:flex-col ui:gap-3 ui:border-b ui:p-3 ui:md:border-e ui:md:border-b-0">
    <TabsPrimitive.List aria-label={listLabel} class="ui:flex ui:flex-col ui:gap-1">
      {#each items as item (item.value)}
        <TabsPrimitive.Trigger
          value={item.value}
          data-slot="list-panel-item"
          onclick={() => selectItem(item.value)}
          onkeydown={(event) => handleItemKeydown(event, item.value)}
          class="ui:group ui:text-foreground ui:hover:bg-muted/60 ui:data-[state=active]:bg-muted ui:focus-visible:ring-ring/50 ui:flex ui:w-full ui:cursor-pointer ui:items-center ui:gap-3 ui:rounded-lg ui:px-2 ui:py-1.5 ui:text-start ui:transition-colors ui:outline-none ui:focus-visible:ring-[3px]"
        >
          {#if item.icon}
            <span
              class="ui:bg-primary/10 ui:text-primary ui:group-data-[state=active]:bg-primary ui:group-data-[state=active]:text-primary-foreground ui:flex ui:size-8 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-md ui:transition-colors"
            >
              <item.icon class="custom ui:size-4" aria-hidden="true" />
            </span>
          {/if}
          <span class="ui:min-w-0 ui:truncate ui:text-sm ui:font-medium">{item.label}</span>
        </TabsPrimitive.Trigger>
      {/each}
    </TabsPrimitive.List>

    {#if footer}
      <div class="ui:-mx-3 ui:mt-auto ui:border-t ui:px-4 ui:pt-3">
        {@render footer()}
      </div>
    {/if}
  </div>

  {#if selectedItem}
    <TabsPrimitive.Content
      value={selectedItem.value}
      data-slot="list-panel-content"
      class="ui:min-h-0 ui:min-w-0 ui:p-2 ui:outline-none ui:md:overflow-y-auto ui:md:px-6 ui:md:pt-2 ui:md:pb-6"
    >
      {@render panel(selectedItem)}
    </TabsPrimitive.Content>
  {/if}
</TabsPrimitive.Root>
