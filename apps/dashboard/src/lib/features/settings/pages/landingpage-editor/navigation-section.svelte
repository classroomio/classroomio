<script lang="ts">
  import cloneDeep from 'lodash/cloneDeep';
  import set from 'lodash/set';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { Switch } from '@cio/ui/base/switch';
  import { kbSiteApi } from '$features/kb/api/kb-site.svelte';
  import type { OrgLandingPageJson } from '$lib/utils/types/org';
  import ButtonLinkFields from './button-link-fields.svelte';

  interface Props {
    settings: OrgLandingPageJson;
    markDirty: () => void;
  }

  let { settings = $bindable(), markDirty }: Props = $props();

  function setter(value: unknown, setterKey: string) {
    if (typeof value === 'undefined') {
      return;
    }

    const nextSettings = cloneDeep(settings);
    set(nextSettings, setterKey, value);
    settings = nextSettings;
    markDirty();
  }

  function addNavigationItem() {
    settings = {
      ...settings,
      navItems: [
        ...settings.navItems,
        {
          label: t.get('settings.landing_page.editor.navigation.default_label'),
          href: '#'
        }
      ]
    };
    markDirty();
  }

  const helpSiteLink = $derived(settings.helpSiteLink ?? { enabled: true, label: '' });
  const helpSiteLinkPlaceholder = $derived(kbSiteApi.landingLink?.name || $t('kb.site.help_center'));

  function updateHelpSiteLink(changes: Partial<NonNullable<OrgLandingPageJson['helpSiteLink']>>) {
    settings = { ...settings, helpSiteLink: { ...helpSiteLink, ...changes } };
    markDirty();
  }

  function removeNavigationItem(index: number) {
    settings = {
      ...settings,
      navItems: settings.navItems.filter((_, itemIndex) => itemIndex !== index)
    };
    markDirty();
  }
</script>

<div class="space-y-7">
  <Field.Legend>{$t('settings.landing_page.editor.sections.navigation')}</Field.Legend>

  {#each settings.navItems as navItem, index (index)}
    <ButtonLinkFields
      label={navItem.label}
      href={navItem.href}
      labelFieldLabel={$t('settings.landing_page.editor.navigation.link_label')}
      hrefFieldLabel={$t('settings.landing_page.editor.navigation.link_href')}
      className="group ui:border-border relative space-y-3 border-b pb-5"
      removeAriaLabel={$t('settings.landing_page.editor.navigation.remove')}
      onLabelInput={(value) => setter(value, `navItems.${index}.label`)}
      onHrefInput={(value) => setter(value, `navItems.${index}.href`)}
      onRemove={() => removeNavigationItem(index)}
    />
  {/each}
  <Button type="button" variant="outline" onclick={addNavigationItem}>
    {$t('settings.landing_page.editor.navigation.add')}
  </Button>

  <div class="ui:border-border space-y-3 border-t pt-5">
    <Field.Field orientation="horizontal">
      <Switch
        id="landing-help-site-link-toggle"
        checked={helpSiteLink.enabled}
        onCheckedChange={(checked) => updateHelpSiteLink({ enabled: checked === true })}
      />
      <Field.Label for="landing-help-site-link-toggle">
        {$t('settings.landing_page.editor.navigation.help_site.toggle')}
      </Field.Label>
    </Field.Field>
    <Field.Description>{$t('settings.landing_page.editor.navigation.help_site.description')}</Field.Description>

    {#if helpSiteLink.enabled}
      <Field.Field>
        <Field.Label for="landing-help-site-link-label">
          {$t('settings.landing_page.editor.navigation.link_label')}
        </Field.Label>
        <Input
          id="landing-help-site-link-label"
          value={helpSiteLink.label}
          placeholder={helpSiteLinkPlaceholder}
          oninput={(event) => updateHelpSiteLink({ label: event.currentTarget.value })}
        />
      </Field.Field>
    {/if}
  </div>
</div>
