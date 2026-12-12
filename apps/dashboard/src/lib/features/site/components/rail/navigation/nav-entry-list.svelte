<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import ItemCard from './item-card.svelte';
  import NavEntryEditor from './nav-entry-editor.svelte';
  import { createNavEntry, removeListItem, replaceListItem, type NavEntry } from './navigation-utils';
  import SortableList from './sortable-list.svelte';

  interface Props {
    entries: NavEntry[];
    path: string;
    max: number;
    listType: string;
    heading: string;
    addText: string;
    showDescription?: boolean;
    onchange: (entries: NavEntry[]) => void;
  }

  let { entries, path, max, listType, heading, addText, showDescription = true, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();

  const listError = $derived(errorFor(path));
</script>

<div class="flex flex-col gap-2">
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{heading}</Field.Label>
    <span class="ui:text-muted-foreground text-xs">{entries.length}/{max}</span>
  </div>

  <SortableList items={entries} type={listType} onreorder={onchange}>
    {#snippet row(entry, index, handle)}
      <ItemCard
        title={entry.label || $t('site.navigation.entry.untitled')}
        {handle}
        onremove={() => onchange(removeListItem(entries, index))}
      >
        <NavEntryEditor
          {entry}
          path={`${path}.${index}`}
          {showDescription}
          onchange={(next) => onchange(replaceListItem(entries, index, next))}
        />
      </ItemCard>
    {/snippet}
  </SortableList>

  {#if listError}
    <Field.Error>{listError}</Field.Error>
  {/if}

  <Button
    variant="outline"
    size="sm"
    disabled={entries.length >= max}
    onclick={() => onchange([...entries, createNavEntry($t('site.navigation.entry.new'))])}
  >
    <PlusIcon />
    {addText}
  </Button>
</div>
