<script lang="ts">
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as ToggleGroup from '@cio/ui/base/toggle-group';

  interface Props {
    label: string;
    options: ReadonlyArray<{ value: string; label: string }>;
    value?: string;
    defaultValue?: string;
    onchange: (value: string | undefined) => boolean;
  }

  let { label, options, value, defaultValue, onchange }: Props = $props();

  function handleValueChange(next: string) {
    if (!next) return;

    onchange(next);
  }
</script>

<Field.Field>
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{label}</Field.Label>

    {#if value !== undefined}
      <Button
        variant="secondary"
        size="icon-xs"
        aria-label={$t('site.theme.reset_token', { label })}
        onclick={() => onchange(undefined)}
      >
        <RotateCcwIcon />
      </Button>
    {/if}
  </div>

  <ToggleGroup.Root
    type="single"
    variant="outline"
    size="sm"
    spacing={0}
    class="w-full"
    value={value ?? defaultValue ?? ''}
    onValueChange={handleValueChange}
    aria-label={label}
  >
    {#each options as option (option.value)}
      <ToggleGroup.Item
        value={option.value}
        class={[
          'min-w-0 flex-1 rounded-none px-1 text-xs first:rounded-l-md last:rounded-r-md',
          value === undefined && option.value === defaultValue ? 'ui:bg-muted' : ''
        ]}
      >
        {option.label}
      </ToggleGroup.Item>
    {/each}
  </ToggleGroup.Root>
</Field.Field>
