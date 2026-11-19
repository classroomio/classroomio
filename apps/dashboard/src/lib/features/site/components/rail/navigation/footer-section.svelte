<script lang="ts">
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { SITE_FOOTER_SOCIAL_PLATFORMS, type TSiteFooter } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import FooterColumnEditor from './footer-column-editor.svelte';
  import FooterLinkList from './footer-link-list.svelte';
  import ItemCard from './item-card.svelte';
  import NavSection from './nav-section.svelte';
  import {
    createFooterColumn,
    emptyToUndefined,
    FOOTER_BOTTOM_LINKS_MAX,
    FOOTER_COLUMNS_MAX,
    FOOTER_SOCIALS_MAX,
    removeListItem,
    replaceListItem
  } from './navigation-utils';
  import SelectField from './select-field.svelte';
  import SortableList from './sortable-list.svelte';

  type FooterBrand = TSiteFooter['brand'];
  type FooterSocial = FooterBrand['socials'][number];
  type FooterColumn = TSiteFooter['columns'][number];

  interface Props {
    footer: TSiteFooter;
  }

  let { footer }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  let newestColumnId = $state('');

  const platformOptions = $derived(
    SITE_FOOTER_SOCIAL_PLATFORMS.map((platform) => ({
      value: platform,
      label: $t(`site.navigation.footer.platforms.${platform}`)
    }))
  );
  const bottomLinks = $derived(footer.bottom?.links ?? []);

  function patchFooter(patch: Partial<TSiteFooter>) {
    session.updateChrome((chrome) => ({ ...chrome, footer: { ...chrome.footer, ...patch } }));
  }

  function patchBrand(patch: Partial<FooterBrand>) {
    patchFooter({ brand: { ...footer.brand, ...patch } });
  }

  function patchBottom(patch: Partial<NonNullable<TSiteFooter['bottom']>>) {
    patchFooter({ bottom: { links: [], ...footer.bottom, ...patch } });
  }

  function changeSocial(index: number, social: FooterSocial) {
    patchBrand({ socials: replaceListItem(footer.brand.socials, index, social) });
  }

  function changeColumns(columns: FooterColumn[]) {
    patchFooter({ columns });
  }

  function addColumn() {
    const column = createFooterColumn($t('site.navigation.footer.column_new'));

    newestColumnId = column.id;
    changeColumns([...footer.columns, column]);
  }
</script>

<NavSection title={$t('site.navigation.footer.title')}>
  <TextareaField
    label={$t('site.navigation.footer.tagline')}
    value={footer.brand.tagline ?? ''}
    maxlength={2000}
    rows={3}
    errorMessage={errorFor('footer.brand.tagline')}
    oninput={(event) => patchBrand({ tagline: emptyToUndefined(event.currentTarget.value) })}
  />
  <InputField
    label={$t('site.navigation.footer.copyright')}
    value={footer.brand.copyright ?? ''}
    errorMessage={errorFor('footer.brand.copyright')}
    maxLength={120}
    onInput={(event) => patchBrand({ copyright: emptyToUndefined(event.currentTarget.value) })}
  />

  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between gap-2">
      <Field.Label>{$t('site.navigation.footer.socials')}</Field.Label>
      <span class="ui:text-muted-foreground text-xs">{footer.brand.socials.length}/{FOOTER_SOCIALS_MAX}</span>
    </div>

    {#each footer.brand.socials as social, index (index)}
      <ItemCard
        title={$t(`site.navigation.footer.platforms.${social.platform}`)}
        onremove={() => patchBrand({ socials: removeListItem(footer.brand.socials, index) })}
      >
        <SelectField
          label={$t('site.navigation.footer.social_platform')}
          value={social.platform}
          options={platformOptions}
          onchange={(platform) => changeSocial(index, { ...social, platform: platform as FooterSocial['platform'] })}
        />
        <InputField
          label={$t('site.navigation.footer.social_url')}
          value={social.href}
          placeholder="https://"
          errorMessage={errorFor(`footer.brand.socials.${index}.href`)}
          maxLength={2048}
          onInput={(event) => changeSocial(index, { ...social, href: event.currentTarget.value })}
        />
      </ItemCard>
    {/each}

    <Button
      variant="outline"
      size="sm"
      disabled={footer.brand.socials.length >= FOOTER_SOCIALS_MAX}
      onclick={() => patchBrand({ socials: [...footer.brand.socials, { platform: 'website', href: 'https://' }] })}
    >
      <PlusIcon />
      {$t('site.navigation.footer.add_social')}
    </Button>
  </div>

  <Field.Separator />

  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between gap-2">
      <Field.Label>{$t('site.navigation.footer.columns')}</Field.Label>
      <span class="ui:text-muted-foreground text-xs">{footer.columns.length}/{FOOTER_COLUMNS_MAX}</span>
    </div>

    <SortableList items={footer.columns} type="footer-columns" onreorder={changeColumns}>
      {#snippet row(column, index, handle)}
        <ItemCard
          title={column.heading || $t('site.navigation.footer.column_untitled')}
          subtitle={$t('site.navigation.footer.column_link_count', { count: column.links.length })}
          {handle}
          collapsible
          defaultOpen={column.id === newestColumnId}
          onremove={() => changeColumns(removeListItem(footer.columns, index))}
        >
          <FooterColumnEditor
            {column}
            path={`footer.columns.${index}`}
            onchange={(next) => changeColumns(replaceListItem(footer.columns, index, next))}
          />
        </ItemCard>
      {/snippet}
    </SortableList>

    <Button variant="outline" size="sm" disabled={footer.columns.length >= FOOTER_COLUMNS_MAX} onclick={addColumn}>
      <PlusIcon />
      {$t('site.navigation.footer.add_column')}
    </Button>
  </div>

  <Field.Separator />

  <InputField
    label={$t('site.navigation.footer.bottom_text')}
    value={footer.bottom?.text ?? ''}
    errorMessage={errorFor('footer.bottom.text')}
    maxLength={120}
    onInput={(event) => patchBottom({ text: emptyToUndefined(event.currentTarget.value) })}
  />

  <FooterLinkList
    links={bottomLinks}
    path="footer.bottom.links"
    max={FOOTER_BOTTOM_LINKS_MAX}
    listType="footer-bottom-links"
    heading={$t('site.navigation.footer.bottom_links')}
    addText={$t('site.navigation.footer.add_link')}
    onchange={(links) => patchBottom({ links })}
  />
</NavSection>
