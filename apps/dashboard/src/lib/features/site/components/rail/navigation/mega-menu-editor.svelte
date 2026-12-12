<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import type { TSiteLink, TSiteNavItem } from '@cio/utils/validation/site';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import ItemCard from './item-card.svelte';
  import LabeledLinkEditor from './labeled-link-editor.svelte';
  import LinkField from './link-field.svelte';
  import NavEntryList from './nav-entry-list.svelte';
  import SwitchField from './switch-field.svelte';
  import {
    createEmptyLink,
    createMegaColumn,
    emptyToUndefined,
    MEGA_COLUMNS_MAX,
    MEGA_ENTRIES_MAX,
    removeListItem,
    replaceListItem,
    type NavMegaColumn,
    type TLabeledLink
  } from './navigation-utils';
  import SortableList from './sortable-list.svelte';

  type MegaItem = Extract<TSiteNavItem, { kind: 'mega' }>;

  interface Props {
    item: MegaItem;
    path: string;
    onchange: (item: MegaItem) => void;
  }

  let { item, path, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();

  let newestColumnId = $state('');

  const columnsError = $derived(errorFor(`${path}.columns`));

  function changeColumns(columns: NavMegaColumn[]) {
    onchange({ ...item, columns });
  }

  function changeColumn(index: number, column: NavMegaColumn) {
    changeColumns(replaceListItem(item.columns, index, column));
  }

  function addColumn() {
    const column = createMegaColumn($t('site.navigation.header.mega.new_column'));

    newestColumnId = column.id;
    changeColumns([...item.columns, column]);
  }

  function createPromo() {
    return { title: $t('site.navigation.header.mega.promo_default_title') };
  }
</script>

<div class="flex flex-col gap-2">
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{$t('site.navigation.header.mega.columns')}</Field.Label>
    <span class="ui:text-muted-foreground text-xs">{item.columns.length}/{MEGA_COLUMNS_MAX}</span>
  </div>

  <SortableList items={item.columns} type={`mega-columns-${item.id}`} onreorder={changeColumns}>
    {#snippet row(column, index, handle)}
      {@const columnPath = `${path}.columns.${index}`}
      <ItemCard
        title={column.heading || $t('site.navigation.header.mega.untitled_column')}
        subtitle={$t('site.navigation.header.mega.entry_count', { count: column.items.length })}
        {handle}
        collapsible
        defaultOpen={column.id === newestColumnId}
        onremove={() => changeColumns(removeListItem(item.columns, index))}
      >
        <InputField
          label={$t('site.navigation.header.mega.heading')}
          value={column.heading}
          errorMessage={errorFor(`${columnPath}.heading`)}
          maxLength={120}
          onInput={(event) => changeColumn(index, { ...column, heading: event.currentTarget.value })}
        />

        <LinkField
          label={$t('site.navigation.header.mega.heading_link')}
          path={`${columnPath}.link`}
          value={column.link}
          onchange={(link: TSiteLink | undefined) => changeColumn(index, { ...column, link })}
        />

        <NavEntryList
          entries={column.items}
          path={`${columnPath}.items`}
          max={MEGA_ENTRIES_MAX}
          listType={`mega-entries-${column.id}`}
          heading={$t('site.navigation.header.mega.entries')}
          addText={$t('site.navigation.header.mega.add_entry')}
          onchange={(items) => changeColumn(index, { ...column, items })}
        />

        <LabeledLinkEditor
          path={`${columnPath}.more`}
          labelText={$t('site.navigation.header.mega.more_label')}
          linkText={$t('site.navigation.header.mega.more_link')}
          toggleText={$t('site.navigation.header.mega.more_toggle')}
          value={column.more}
          createValue={(): TLabeledLink => ({
            label: $t('site.navigation.header.mega.more_default'),
            link: createEmptyLink()
          })}
          onchange={(more) => changeColumn(index, { ...column, more })}
        />
      </ItemCard>
    {/snippet}
  </SortableList>

  {#if columnsError}
    <Field.Error>{columnsError}</Field.Error>
  {/if}

  <Button variant="outline" size="sm" disabled={item.columns.length >= MEGA_COLUMNS_MAX} onclick={addColumn}>
    <PlusIcon />
    {$t('site.navigation.header.mega.add_column')}
  </Button>
</div>

<Field.Separator />

<SwitchField
  label={$t('site.navigation.header.mega.promo_toggle')}
  checked={item.promo !== undefined}
  onchange={(checked) => onchange({ ...item, promo: checked ? createPromo() : undefined })}
/>

{#if item.promo}
  {@const promo = item.promo}
  <InputField
    label={$t('site.navigation.header.mega.promo_title')}
    value={promo.title}
    errorMessage={errorFor(`${path}.promo.title`)}
    maxLength={120}
    onInput={(event) => onchange({ ...item, promo: { ...promo, title: event.currentTarget.value } })}
  />
  <TextareaField
    label={$t('site.navigation.header.mega.promo_text')}
    value={promo.text ?? ''}
    maxlength={2000}
    rows={3}
    oninput={(event) => onchange({ ...item, promo: { ...promo, text: emptyToUndefined(event.currentTarget.value) } })}
  />
  <LabeledLinkEditor
    path={`${path}.promo.button`}
    labelText={$t('site.navigation.header.mega.promo_button_label')}
    linkText={$t('site.navigation.header.mega.promo_button_link')}
    toggleText={$t('site.navigation.header.mega.promo_button_toggle')}
    value={promo.button}
    createValue={(): TLabeledLink => ({
      label: $t('site.navigation.header.mega.promo_button_default'),
      link: createEmptyLink()
    })}
    onchange={(button) => onchange({ ...item, promo: { ...promo, button } })}
  />
{/if}
