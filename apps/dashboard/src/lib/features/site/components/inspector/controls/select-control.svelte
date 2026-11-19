<script lang="ts">
  import * as Select from '@cio/ui/base/select';

  interface Option {
    value: string;
    label: string;
  }

  interface Props {
    value?: string;
    options: Option[];
    placeholder?: string;
    ariaLabel?: string;
    disabled?: boolean;
    onchange: (value: string) => void;
  }

  let { value = '', options, placeholder = '', ariaLabel, disabled = false, onchange }: Props = $props();

  const selectedLabel = $derived(options.find((option) => option.value === value)?.label ?? placeholder);
</script>

<Select.Root type="single" {value} {disabled} onValueChange={onchange}>
  <Select.Trigger class="w-full max-w-full" aria-label={ariaLabel}>
    {selectedLabel}
  </Select.Trigger>
  <Select.Content>
    {#each options as option (option.value)}
      <Select.Item value={option.value} label={option.label}>
        {option.label}
      </Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
