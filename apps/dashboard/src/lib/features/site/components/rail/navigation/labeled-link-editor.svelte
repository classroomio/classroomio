<script lang="ts" generics="TValue extends TLabeledLink">
  import { InputField } from '@cio/ui/custom/input-field';
  import { getChromeIssuesContext } from './chrome-issues-context';
  import LinkField from './link-field.svelte';
  import SwitchField from './switch-field.svelte';
  import type { TLabeledLink } from './navigation-utils';

  interface Props {
    path: string;
    labelText: string;
    linkText: string;
    value?: TValue;
    toggleText?: string;
    createValue?: () => TValue;
    onchange: (value: TValue | undefined) => void;
  }

  let { path, labelText, linkText, value, toggleText, createValue, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();
</script>

{#if toggleText && createValue}
  <SwitchField
    label={toggleText}
    checked={value !== undefined}
    onchange={(checked) => onchange(checked ? createValue() : undefined)}
  />
{/if}

{#if value}
  <InputField
    label={labelText}
    value={value.label}
    errorMessage={errorFor(`${path}.label`)}
    maxLength={120}
    onInput={(event) => onchange({ ...value, label: event.currentTarget.value })}
  />
  <LinkField
    label={linkText}
    path={`${path}.link`}
    value={value.link}
    required
    onchange={(link) => link && onchange({ ...value, link })}
  />
{/if}
