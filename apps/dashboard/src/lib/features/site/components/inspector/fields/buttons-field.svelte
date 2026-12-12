<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import type { TSiteButton } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { createNodeId } from '../../../utils/document-commands';
  import SortableList from '../controls/sortable-list.svelte';
  import ButtonEditor from './button-editor.svelte';

  interface Props {
    value: TSiteButton[];
    maxItems?: number;
    onchange: (buttons: TSiteButton[]) => void;
  }

  let { value, maxItems, onchange }: Props = $props();

  const isFull = $derived(maxItems !== undefined && value.length >= maxItems);

  function addButton() {
    onchange([
      ...value,
      {
        id: createNodeId(),
        label: t.get('site.inspector.button.default_label'),
        link: { kind: 'page', value: '' },
        variant: value.length === 0 ? 'primary' : 'secondary'
      }
    ]);
  }

  function updateButton(id: string, next: TSiteButton | undefined) {
    if (!next) return;

    onchange(value.map((button) => (button.id === id ? next : button)));
  }

  function removeButton(id: string) {
    onchange(value.filter((button) => button.id !== id));
  }
</script>

<div class="flex flex-col gap-2">
  <SortableList items={value} onreorder={onchange}>
    {#snippet row(button)}
      <ButtonEditor
        value={button}
        onchange={(next) => updateButton(button.id, next)}
        onremove={() => removeButton(button.id)}
      />
    {/snippet}
  </SortableList>

  <Button variant="outline" size="sm" class="w-fit" disabled={isFull} onclick={addButton}>
    <PlusIcon />
    {$t('site.inspector.button.add')}
  </Button>
</div>
