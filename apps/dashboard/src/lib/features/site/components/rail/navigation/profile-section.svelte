<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import * as Field from '@cio/ui/base/field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import type { TSiteProfile } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import NavSection from './nav-section.svelte';
  import { emptyToUndefined, PROFILE_SAME_AS_MAX } from './navigation-utils';
  import UrlListEditor from './url-list-editor.svelte';

  type ProfileAddress = NonNullable<TSiteProfile['address']>;

  interface Props {
    profile: TSiteProfile;
  }

  const ADDRESS_FIELDS = ['street', 'locality', 'region', 'postalCode', 'country'] as const;

  let { profile }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  function patchProfile(patch: Partial<TSiteProfile>) {
    session.updateChrome((chrome) => ({ ...chrome, profile: { ...chrome.profile, ...patch } }));
  }

  function patchAddress(field: (typeof ADDRESS_FIELDS)[number], value: string) {
    const address: ProfileAddress = { ...profile.address, [field]: emptyToUndefined(value) };
    const hasAnyValue = Object.values(address).some((entry) => entry !== undefined);

    patchProfile({ address: hasAnyValue ? address : undefined });
  }
</script>

<NavSection title={$t('site.navigation.profile.title')}>
  <InputField
    label={$t('site.navigation.profile.name')}
    value={profile.name ?? ''}
    errorMessage={errorFor('profile.name')}
    maxLength={120}
    onInput={(event) => patchProfile({ name: emptyToUndefined(event.currentTarget.value) })}
  />
  <TextareaField
    label={$t('site.navigation.profile.description')}
    value={profile.description ?? ''}
    maxlength={2000}
    rows={3}
    errorMessage={errorFor('profile.description')}
    oninput={(event) => patchProfile({ description: emptyToUndefined(event.currentTarget.value) })}
  />
  <InputField
    label={$t('site.navigation.profile.email')}
    type="email"
    value={profile.email ?? ''}
    errorMessage={errorFor('profile.email')}
    maxLength={254}
    onInput={(event) => patchProfile({ email: emptyToUndefined(event.currentTarget.value) })}
  />
  <InputField
    label={$t('site.navigation.profile.phone')}
    type="tel"
    value={profile.phone ?? ''}
    errorMessage={errorFor('profile.phone')}
    maxLength={32}
    onInput={(event) => patchProfile({ phone: emptyToUndefined(event.currentTarget.value) })}
  />

  <Field.Separator />

  <Field.Set>
    <Field.Legend variant="label">{$t('site.navigation.profile.address.title')}</Field.Legend>
    <Field.Group>
      {#each ADDRESS_FIELDS as field (field)}
        <InputField
          label={$t(`site.navigation.profile.address.${field}`)}
          value={profile.address?.[field] ?? ''}
          errorMessage={errorFor(`profile.address.${field}`)}
          maxLength={field === 'postalCode' ? 20 : 120}
          onInput={(event) => patchAddress(field, event.currentTarget.value)}
        />
      {/each}
    </Field.Group>
  </Field.Set>

  <Field.Separator />

  <UrlListEditor
    label={$t('site.navigation.profile.same_as')}
    addText={$t('site.navigation.profile.add_same_as')}
    urls={profile.sameAs}
    path="profile.sameAs"
    max={PROFILE_SAME_AS_MAX}
    onchange={(sameAs) => patchProfile({ sameAs })}
  />

  <InputField
    label={$t('site.navigation.profile.logo')}
    value={profile.logo ?? ''}
    placeholder="https://"
    errorMessage={errorFor('profile.logo')}
    maxLength={2048}
    onInput={(event) => patchProfile({ logo: emptyToUndefined(event.currentTarget.value) })}
  />
</NavSection>
