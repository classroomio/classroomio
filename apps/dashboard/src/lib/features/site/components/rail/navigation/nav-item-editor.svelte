<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import * as Field from '@cio/ui/base/field';
  import * as ToggleGroup from '@cio/ui/base/toggle-group';
  import { InputField } from '@cio/ui/custom/input-field';
  import type { TSiteNavItem } from '@cio/utils/validation/site';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import DropdownEditor from './dropdown-editor.svelte';
  import LinkField from './link-field.svelte';
  import MegaMenuEditor from './mega-menu-editor.svelte';
  import { convertNavItemKind, NAV_ITEM_KINDS, type NavItemKind } from './navigation-utils';

  interface Props {
    item: TSiteNavItem;
    path: string;
    onchange: (item: TSiteNavItem) => void;
  }

  let { item, path, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();

  function handleKindChange(next: string) {
    if (!next || next === item.kind) return;

    onchange(convertNavItemKind(item, next as NavItemKind));
  }
</script>

<InputField
  label={$t('site.navigation.header.item.label')}
  value={item.label}
  errorMessage={errorFor(`${path}.label`)}
  maxLength={120}
  onInput={(event) => onchange({ ...item, label: event.currentTarget.value })}
/>

<Field.Field>
  <Field.Label>{$t('site.navigation.header.item.kind')}</Field.Label>
  <ToggleGroup.Root
    type="single"
    variant="outline"
    size="sm"
    spacing={0}
    class="w-full"
    value={item.kind}
    onValueChange={handleKindChange}
    aria-label={$t('site.navigation.header.item.kind')}
  >
    {#each NAV_ITEM_KINDS as kind (kind)}
      <ToggleGroup.Item
        value={kind}
        class="min-w-0 flex-1 rounded-none px-1 text-xs first:rounded-l-md last:rounded-r-md"
      >
        {$t(`site.navigation.header.item.kinds.${kind}`)}
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</Field.Field>

{#if item.kind === 'link'}
  <LinkField
    label={$t('site.navigation.header.item.link')}
    path={`${path}.link`}
    value={item.link}
    required
    onchange={(link) => link && onchange({ ...item, link })}
  />
{:else if item.kind === 'dropdown'}
  <DropdownEditor {item} {path} {onchange} />
{:else}
  <MegaMenuEditor {item} {path} {onchange} />
{/if}
