<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import LinkField from './link-field.svelte';
  import NavSection from './nav-section.svelte';
  import { emptyToUndefined } from './navigation-utils';
  import SwitchField from './switch-field.svelte';

  type CookieBanner = TSiteChrome['cookieBanner'];

  interface Props {
    cookieBanner: CookieBanner;
  }

  let { cookieBanner }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  function patchCookieBanner(patch: Partial<CookieBanner>) {
    session.updateChrome((chrome) => ({ ...chrome, cookieBanner: { ...chrome.cookieBanner, ...patch } }));
  }
</script>

<NavSection title={$t('site.navigation.cookie.title')}>
  <SwitchField
    label={$t('site.navigation.cookie.enabled')}
    checked={cookieBanner.enabled}
    onchange={(enabled) => patchCookieBanner({ enabled })}
  />
  <InputField
    label={$t('site.navigation.cookie.banner_title')}
    value={cookieBanner.title ?? ''}
    errorMessage={errorFor('cookieBanner.title')}
    maxLength={120}
    onInput={(event) => patchCookieBanner({ title: emptyToUndefined(event.currentTarget.value) })}
  />
  <TextareaField
    label={$t('site.navigation.cookie.text')}
    value={cookieBanner.text ?? ''}
    maxlength={2000}
    rows={3}
    errorMessage={errorFor('cookieBanner.text')}
    oninput={(event) => patchCookieBanner({ text: emptyToUndefined(event.currentTarget.value) })}
  />
  <LinkField
    label={$t('site.navigation.cookie.privacy_link')}
    path="cookieBanner.privacyLink"
    value={cookieBanner.privacyLink}
    onchange={(privacyLink) => patchCookieBanner({ privacyLink })}
  />
</NavSection>
