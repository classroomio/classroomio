<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import XIcon from '@lucide/svelte/icons/x';

  import { t } from '$lib/utils/functions/translations';

  interface Props {
    id: string;
    value: string[];
    maxItems?: number;
    onchange: (items: string[]) => void;
  }

  let { id, value, maxItems, onchange }: Props = $props();

  const isFull = $derived(maxItems !== undefined && value.length >= maxItems);

  function updateItem(index: number, next: string) {
    onchange(value.map((item, itemIndex) => (itemIndex === index ? next : item)));
  }

  function removeItem(index: number) {
    onchange(value.filter((_, itemIndex) => itemIndex !== index));
  }
</script>

<div class="flex flex-col gap-2">
  {#each value as item, index (index)}
    <div class="flex items-center gap-2">
      <Input
        id={`${id}-${index}`}
        value={item}
        aria-label={$t('site.inspector.string_list.item', { number: index + 1 })}
        oninput={(event) => updateItem(index, event.currentTarget.value)}
      />
      <Button
        variant="secondary"
        size="icon-sm"
        aria-label={$t('site.inspector.remove')}
        title={$t('site.inspector.remove')}
        onclick={() => removeItem(index)}
      >
        <XIcon />
      </Button>
    </div>
  {/each}

  <Button variant="outline" size="sm" class="w-fit" disabled={isFull} onclick={() => onchange([...value, ''])}>
    <PlusIcon />
    {$t('site.inspector.string_list.add')}
  </Button>
</div>
