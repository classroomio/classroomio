<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { InputField } from '@cio/ui/custom/input-field';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import LinkField from './link-field.svelte';
  import { emptyToUndefined, type NavEntry } from './navigation-utils';

  interface Props {
    entry: NavEntry;
    path: string;
    showDescription?: boolean;
    onchange: (entry: NavEntry) => void;
  }

  let { entry, path, showDescription = true, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();
</script>

<InputField
  label={$t('site.navigation.entry.label')}
  value={entry.label}
  errorMessage={errorFor(`${path}.label`)}
  maxLength={120}
  onInput={(event) => onchange({ ...entry, label: event.currentTarget.value })}
/>

{#if showDescription}
  <InputField
    label={$t('site.navigation.entry.description')}
    value={entry.description ?? ''}
    errorMessage={errorFor(`${path}.description`)}
    maxLength={2000}
    onInput={(event) => onchange({ ...entry, description: emptyToUndefined(event.currentTarget.value) })}
  />
{/if}

<LinkField
  label={$t('site.navigation.entry.link')}
  path={`${path}.link`}
  value={entry.link}
  required
  onchange={(link) => link && onchange({ ...entry, link })}
/>
