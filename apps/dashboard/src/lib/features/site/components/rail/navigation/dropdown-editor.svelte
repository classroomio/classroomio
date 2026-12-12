<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import type { TSiteLink, TSiteNavItem } from '@cio/utils/validation/site';
  import LinkField from './link-field.svelte';
  import NavEntryList from './nav-entry-list.svelte';
  import { DROPDOWN_CHILDREN_MAX } from './navigation-utils';

  type DropdownItem = Extract<TSiteNavItem, { kind: 'dropdown' }>;

  interface Props {
    item: DropdownItem;
    path: string;
    onchange: (item: DropdownItem) => void;
  }

  let { item, path, onchange }: Props = $props();
</script>

<LinkField
  label={$t('site.navigation.header.dropdown.link')}
  path={`${path}.link`}
  value={item.link}
  onchange={(link: TSiteLink | undefined) => onchange({ ...item, link })}
/>

<NavEntryList
  entries={item.children}
  path={`${path}.children`}
  max={DROPDOWN_CHILDREN_MAX}
  listType={`dropdown-${item.id}`}
  heading={$t('site.navigation.header.dropdown.children')}
  addText={$t('site.navigation.header.dropdown.add_child')}
  onchange={(children) => onchange({ ...item, children })}
/>
