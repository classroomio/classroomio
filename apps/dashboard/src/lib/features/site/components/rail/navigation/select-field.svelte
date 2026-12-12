<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';

  interface Props {
    label: string;
    value: string;
    options: ReadonlyArray<{ value: string; label: string }>;
    onchange: (value: string) => void;
  }

  let { label, value, options, onchange }: Props = $props();

  const selectedLabel = $derived(options.find((option) => option.value === value)?.label ?? value);

  function handleValueChange(next: string) {
    if (next) onchange(next);
  }
</script>

<Field.Field>
  <Field.Label>{label}</Field.Label>
  <Select.Root type="single" {value} onValueChange={handleValueChange}>
    <Select.Trigger class="w-full max-w-none" aria-label={label}>{selectedLabel}</Select.Trigger>
    <Select.Content>
      {#each options as option (option.value)}
        <Select.Item value={option.value}>{option.label}</Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
</Field.Field>
