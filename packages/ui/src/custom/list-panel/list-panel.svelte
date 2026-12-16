<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Tabs as TabsPrimitive } from 'bits-ui';

  import { cn } from '../../tools';
  import { Search } from '../search';
  import { filterListPanelItems } from './list-panel-utils';
  import type { ListPanelItem } from './types';

  interface Props {
    items: ListPanelItem[];
    value?: string;
    query?: string;
    listLabel: string;
    searchPlaceholder: string;
    emptyLabel: string;
    class?: string;
    panel: Snippet<[item: ListPanelItem]>;
    footer?: Snippet;
  }

  let {
    items,
    value = $bindable(''),
    query = $bindable(''),
    listLabel,
    searchPlaceholder,
    emptyLabel,
    class: className = '',
    panel,
    footer
  }: Props = $props();

  const visibleItems = $derived(filterListPanelItems(items, query));
  const selectedItem = $derived(items.find((item) => item.value === value) ?? items[0]);

  function selectItem(nextValue: string) {
    value = nextValue;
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
  <div
    class="ui:flex ui:min-h-0 ui:flex-col ui:gap-3 ui:border-b ui:border-dashed ui:p-3 ui:md:border-e ui:md:border-b-0"
  >
    <Search bind:value={query} placeholder={searchPlaceholder} class="ui:w-full ui:max-w-none" />

    {#if visibleItems.length > 0}
      <TabsPrimitive.List aria-label={listLabel} class="ui:flex ui:flex-col ui:gap-1">
        {#each visibleItems as item (item.value)}
          <TabsPrimitive.Trigger
            value={item.value}
            data-slot="list-panel-item"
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
    {:else}
      <p class="ui:text-muted-foreground ui:px-2 ui:py-2 ui:text-sm" role="status">{emptyLabel}</p>
    {/if}

    {#if footer}
      <div class="ui:mt-auto ui:border-t ui:px-1 ui:pt-3">
        {@render footer()}
      </div>
    {/if}
  </div>

  {#if selectedItem}
    <TabsPrimitive.Content
      value={selectedItem.value}
      data-slot="list-panel-content"
      class="ui:min-h-0 ui:min-w-0 ui:p-4 ui:outline-none ui:md:overflow-y-auto ui:md:p-6"
    >
      {@render panel(selectedItem)}
    </TabsPrimitive.Content>
  {/if}
</TabsPrimitive.Root>
