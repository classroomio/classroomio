<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { InputField } from '@cio/ui/custom/input-field';
  import {
    SITE_BUTTON_VARIANTS,
    SITE_HEADER_ITEMS_MAX,
    type TSiteHeader,
    type TSiteNavItem
  } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import ImagePicker from '../../inspector/image-picker.svelte';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import ItemCard from './item-card.svelte';
  import LabeledLinkEditor from './labeled-link-editor.svelte';
  import NavItemEditor from './nav-item-editor.svelte';
  import NavSection from './nav-section.svelte';
  import {
    createEmptyLink,
    createNavLinkItem,
    emptyToUndefined,
    removeListItem,
    replaceListItem,
    type TLabeledLink
  } from './navigation-utils';
  import SelectField from './select-field.svelte';
  import SortableList from './sortable-list.svelte';
  import SwitchField from './switch-field.svelte';

  interface Props {
    header: TSiteHeader;
  }

  let { header }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  let newestItemId = $state('');

  const buttonVariantOptions = $derived(
    SITE_BUTTON_VARIANTS.map((variant) => ({
      value: variant,
      label: $t(`site.navigation.header.cta.variants.${variant}`)
    }))
  );
  const itemsError = $derived(errorFor('header.items'));

  function patchHeader(patch: Partial<TSiteHeader>) {
    session.updateChrome((chrome) => ({ ...chrome, header: { ...chrome.header, ...patch } }));
  }

  function changeItems(items: TSiteNavItem[]) {
    patchHeader({ items });
  }

  function addItem() {
    const item = createNavLinkItem($t('site.navigation.header.items.new'));

    newestItemId = item.id;
    changeItems([...header.items, item]);
  }

  function describeKind(item: TSiteNavItem): string {
    return $t(`site.navigation.header.item.kinds.${item.kind}`);
  }
</script>

<NavSection title={$t('site.navigation.header.title')} open>
  <InputField
    label={$t('site.navigation.header.logo_text')}
    value={header.logo.text ?? ''}
    errorMessage={errorFor('header.logo.text')}
    maxLength={120}
    onInput={(event) => patchHeader({ logo: { ...header.logo, text: emptyToUndefined(event.currentTarget.value) } })}
  />

  <Field.Field>
    <Field.Label>{$t('site.navigation.header.logo_image')}</Field.Label>
    <ImagePicker
      value={header.logo.image}
      requireAlt={false}
      onchange={(image) => patchHeader({ logo: { ...header.logo, image } })}
    />
  </Field.Field>

  <Field.Separator />

  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between gap-2">
      <Field.Label>{$t('site.navigation.header.items.label')}</Field.Label>
      <span class="ui:text-muted-foreground text-xs">{header.items.length}/{SITE_HEADER_ITEMS_MAX}</span>
    </div>

    <SortableList items={header.items} type="header-items" onreorder={changeItems}>
      {#snippet row(item, index, handle)}
        <ItemCard
          title={item.label || $t('site.navigation.header.items.untitled')}
          subtitle={describeKind(item)}
          {handle}
          collapsible
          defaultOpen={item.id === newestItemId}
          onremove={() => changeItems(removeListItem(header.items, index))}
        >
          <NavItemEditor
            {item}
            path={`header.items.${index}`}
            onchange={(next) => changeItems(replaceListItem(header.items, index, next))}
          />
        </ItemCard>
      {/snippet}
    </SortableList>

    {#if header.items.length === 0}
      <p class="ui:text-muted-foreground text-xs">{$t('site.navigation.header.items.empty')}</p>
    {/if}

    {#if itemsError}
      <Field.Error>{itemsError}</Field.Error>
    {/if}

    <Button variant="outline" size="sm" disabled={header.items.length >= SITE_HEADER_ITEMS_MAX} onclick={addItem}>
      <PlusIcon />
      {$t('site.navigation.header.items.add')}
    </Button>
  </div>

  <Field.Separator />

  <LabeledLinkEditor
    path="header.secondaryLink"
    labelText={$t('site.navigation.header.secondary.label')}
    linkText={$t('site.navigation.header.secondary.link')}
    toggleText={$t('site.navigation.header.secondary.toggle')}
    value={header.secondaryLink}
    createValue={(): TLabeledLink => ({
      label: $t('site.navigation.header.secondary.default'),
      link: createEmptyLink()
    })}
    onchange={(secondaryLink) => patchHeader({ secondaryLink })}
  />

  <Field.Separator />

  <LabeledLinkEditor
    path="header.cta"
    labelText={$t('site.navigation.header.cta.label')}
    linkText={$t('site.navigation.header.cta.link')}
    toggleText={$t('site.navigation.header.cta.toggle')}
    value={header.cta}
    createValue={() => ({
      label: $t('site.navigation.header.cta.default'),
      link: createEmptyLink(),
      variant: 'primary' as const
    })}
    onchange={(cta) => patchHeader({ cta })}
  />

  {#if header.cta}
    {@const cta = header.cta}
    <SelectField
      label={$t('site.navigation.header.cta.variant')}
      value={cta.variant}
      options={buttonVariantOptions}
      onchange={(variant) => patchHeader({ cta: { ...cta, variant: variant as typeof cta.variant } })}
    />
  {/if}

  <Field.Separator />

  <SwitchField
    label={$t('site.navigation.header.sticky')}
    checked={header.sticky}
    onchange={(sticky) => patchHeader({ sticky })}
  />
  <SwitchField
    label={$t('site.navigation.header.transparent')}
    description={$t('site.navigation.header.transparent_hint')}
    checked={header.transparentOverHero}
    onchange={(transparentOverHero) => patchHeader({ transparentOverHero })}
  />
</NavSection>
