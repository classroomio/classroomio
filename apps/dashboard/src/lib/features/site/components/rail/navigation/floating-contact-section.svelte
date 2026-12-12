<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { InputField } from '@cio/ui/custom/input-field';
  import type { TSiteChrome } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import LinkField from './link-field.svelte';
  import NavSection from './nav-section.svelte';
  import { emptyToUndefined } from './navigation-utils';
  import SelectField from './select-field.svelte';
  import SwitchField from './switch-field.svelte';

  type FloatingContact = TSiteChrome['floatingContact'];

  interface Props {
    floatingContact: FloatingContact;
  }

  const CHANNELS = ['whatsapp', 'phone', 'link'] as const;

  let { floatingContact }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  const channelOptions = $derived(
    CHANNELS.map((channel) => ({ value: channel, label: $t(`site.navigation.floating_contact.channels.${channel}`) }))
  );

  function patchFloatingContact(patch: Partial<FloatingContact>) {
    session.updateChrome((chrome) => ({ ...chrome, floatingContact: { ...chrome.floatingContact, ...patch } }));
  }
</script>

<NavSection title={$t('site.navigation.floating_contact.title')}>
  <SwitchField
    label={$t('site.navigation.floating_contact.enabled')}
    checked={floatingContact.enabled}
    onchange={(enabled) => patchFloatingContact({ enabled })}
  />
  <SelectField
    label={$t('site.navigation.floating_contact.channel')}
    value={floatingContact.channel}
    options={channelOptions}
    onchange={(channel) => patchFloatingContact({ channel: channel as FloatingContact['channel'] })}
  />
  <LinkField
    label={$t('site.navigation.floating_contact.link')}
    path="floatingContact.link"
    value={floatingContact.link}
    onchange={(link) => patchFloatingContact({ link })}
  />
  <InputField
    label={$t('site.navigation.floating_contact.label')}
    value={floatingContact.label ?? ''}
    errorMessage={errorFor('floatingContact.label')}
    maxLength={120}
    onInput={(event) => patchFloatingContact({ label: emptyToUndefined(event.currentTarget.value) })}
  />
</NavSection>
