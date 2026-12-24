<script lang="ts">
  import { SplitPicker } from '@cio/ui';

  const categories = [
    { id: 'all', label: 'All', items: ['Product guide', 'Release notes', 'Help article', 'Runbook'] },
    { id: 'product', label: 'Product docs', items: ['Product guide', 'Release notes'] },
    { id: 'help', label: 'Help center', items: ['Help article'] },
    { id: 'team', label: 'Team', items: ['Runbook'] }
  ];

  let query = $state('');
  let activeId = $state('all');

  const active = $derived(categories.find((category) => category.id === activeId) ?? categories[0]);
  const visible = $derived(active.items.filter((item) => item.toLowerCase().includes(query.trim().toLowerCase())));
</script>

<SplitPicker.Root>
  {#snippet sidebar()}
    <SplitPicker.Search bind:value={query} placeholder="Search" />
    <SplitPicker.Nav label="Categories">
      {#each categories as category (category.id)}
        <SplitPicker.NavItem
          label={category.label}
          count={category.items.length}
          active={category.id === activeId}
          onclick={() => (activeId = category.id)}
        />
      {/each}
    </SplitPicker.Nav>
  {/snippet}

  <ul class="ui:flex ui:flex-col ui:gap-1 ui:p-4 ui:text-sm">
    {#each visible as item (item)}
      <li class="ui:rounded-md ui:border ui:px-3 ui:py-2">{item}</li>
    {/each}
  </ul>
</SplitPicker.Root>
