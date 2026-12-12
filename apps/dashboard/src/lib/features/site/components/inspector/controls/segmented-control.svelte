<script lang="ts">
  import * as ToggleGroup from '@cio/ui/base/toggle-group';

  interface Option {
    value: string;
    label: string;
  }

  interface Props {
    value?: string;
    options: Option[];
    ariaLabel?: string;
    disabled?: boolean;
    onchange: (value: string) => void;
  }

  let { value = '', options, ariaLabel, disabled = false, onchange }: Props = $props();

  function handleChange(next: string) {
    if (!next || next === value) return;

    onchange(next);
  }
</script>

<ToggleGroup.Root
  type="single"
  variant="outline"
  size="sm"
  spacing={0}
  {value}
  {disabled}
  aria-label={ariaLabel}
  class="w-full"
  onValueChange={handleChange}
>
  {#each options as option (option.value)}
    <ToggleGroup.Item value={option.value} class="flex-1 rounded-none first:rounded-s-md last:rounded-e-md">
      {option.label}
    </ToggleGroup.Item>
  {/each}
</ToggleGroup.Root>
