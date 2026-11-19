<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import type { TSiteLink } from '@cio/utils/validation/site';
  import LinkPicker from '../../inspector/link-picker.svelte';
  import { getChromeIssuesContext } from './chrome-issues-context';

  interface Props {
    label: string;
    path: string;
    value?: TSiteLink;
    required?: boolean;
    onchange: (link: TSiteLink | undefined) => void;
  }

  let { label, path, value, required = false, onchange }: Props = $props();

  const errorFor = getChromeIssuesContext();

  const errorMessage = $derived(errorFor(path));

  function handleChange(link: TSiteLink | undefined) {
    if (!link && required) return;

    onchange(link);
  }
</script>

<div class="flex flex-col gap-1">
  <LinkPicker {value} {label} clearable={!required} onchange={handleChange} />

  {#if errorMessage}
    <Field.Error>{errorMessage}</Field.Error>
  {/if}
</div>
