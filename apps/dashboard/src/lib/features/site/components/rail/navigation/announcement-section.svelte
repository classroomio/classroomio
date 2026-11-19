<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { InputField } from '@cio/ui/custom/input-field';
  import type { TSiteAnnouncement } from '@cio/utils/validation/site';
  import { getSiteEditorContext } from '../../../editor/editor-context';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import LinkField from './link-field.svelte';
  import NavSection from './nav-section.svelte';
  import { emptyToUndefined } from './navigation-utils';
  import SelectField from './select-field.svelte';
  import SwitchField from './switch-field.svelte';

  interface Props {
    announcement: TSiteAnnouncement;
  }

  const TONES = ['dark', 'accent', 'light'] as const;

  let { announcement }: Props = $props();

  const session = getSiteEditorContext();
  const errorFor = getChromeIssuesContext();

  const toneOptions = $derived(
    TONES.map((tone) => ({ value: tone, label: $t(`site.navigation.announcement.tones.${tone}`) }))
  );

  function patchAnnouncement(patch: Partial<TSiteAnnouncement>) {
    session.updateChrome((chrome) => ({ ...chrome, announcement: { ...chrome.announcement, ...patch } }));
  }
</script>

<NavSection title={$t('site.navigation.announcement.title')}>
  <SwitchField
    label={$t('site.navigation.announcement.enabled')}
    checked={announcement.enabled}
    onchange={(enabled) => patchAnnouncement({ enabled })}
  />
  <InputField
    label={$t('site.navigation.announcement.badge')}
    value={announcement.badge ?? ''}
    errorMessage={errorFor('announcement.badge')}
    maxLength={120}
    onInput={(event) => patchAnnouncement({ badge: emptyToUndefined(event.currentTarget.value) })}
  />
  <InputField
    label={$t('site.navigation.announcement.text')}
    value={announcement.text ?? ''}
    errorMessage={errorFor('announcement.text')}
    maxLength={120}
    onInput={(event) => patchAnnouncement({ text: emptyToUndefined(event.currentTarget.value) })}
  />
  <InputField
    label={$t('site.navigation.announcement.link_label')}
    value={announcement.linkLabel ?? ''}
    errorMessage={errorFor('announcement.linkLabel')}
    maxLength={120}
    onInput={(event) => patchAnnouncement({ linkLabel: emptyToUndefined(event.currentTarget.value) })}
  />
  <LinkField
    label={$t('site.navigation.announcement.link')}
    path="announcement.link"
    value={announcement.link}
    onchange={(link) => patchAnnouncement({ link })}
  />
  <SelectField
    label={$t('site.navigation.announcement.tone')}
    value={announcement.tone}
    options={toneOptions}
    onchange={(tone) => patchAnnouncement({ tone: tone as TSiteAnnouncement['tone'] })}
  />
  <SwitchField
    label={$t('site.navigation.announcement.dismissible')}
    checked={announcement.dismissible}
    onchange={(dismissible) => patchAnnouncement({ dismissible })}
  />
</NavSection>
