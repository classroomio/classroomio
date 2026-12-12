<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import type { TSiteLink } from '@cio/utils/validation/site';
  import ItemCard from './item-card.svelte';
  import LabeledLinkEditor from './labeled-link-editor.svelte';
  import { createFooterLink, removeListItem, replaceListItem } from './navigation-utils';
  import SortableList from './sortable-list.svelte';

  type FooterLink = { id: string; label: string; link: TSiteLink };

  interface Props {
    links: FooterLink[];
    path: string;
    max: number;
    listType: string;
    heading: string;
    addText: string;
    onchange: (links: FooterLink[]) => void;
  }

  let { links, path, max, listType, heading, addText, onchange }: Props = $props();
</script>

<div class="flex flex-col gap-2">
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{heading}</Field.Label>
    <span class="ui:text-muted-foreground text-xs">{links.length}/{max}</span>
  </div>

  <SortableList items={links} type={listType} onreorder={onchange}>
    {#snippet row(link, index, handle)}
      <ItemCard
        title={link.label || $t('site.navigation.footer.link_untitled')}
        {handle}
        onremove={() => onchange(removeListItem(links, index))}
      >
        <LabeledLinkEditor
          path={`${path}.${index}`}
          labelText={$t('site.navigation.footer.link_label')}
          linkText={$t('site.navigation.footer.link_link')}
          value={link}
          onchange={(next) => next && onchange(replaceListItem(links, index, next))}
        />
      </ItemCard>
    {/snippet}
  </SortableList>

  <Button
    variant="outline"
    size="sm"
    disabled={links.length >= max}
    onclick={() => onchange([...links, createFooterLink($t('site.navigation.footer.link_new'))])}
  >
    <PlusIcon />
    {addText}
  </Button>
</div>
