<script lang="ts">
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';

  interface Props {
    label: string;
    options: readonly string[];
    value?: string;
    defaultFamily?: string;
    onchange: (value: string | undefined) => boolean;
  }

  let { label, options, value, defaultFamily, onchange }: Props = $props();

  const DEFAULT_OPTION = '__default__';

  const defaultName = $derived(defaultFamily ?? $t('site.theme.font.inherited'));

  function handleValueChange(next: string) {
    if (!next) return;

    onchange(next === DEFAULT_OPTION ? undefined : next);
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

  <Select.Root type="single" value={value ?? DEFAULT_OPTION} onValueChange={handleValueChange}>
    <Select.Trigger class="w-full max-w-none" aria-label={label}>
      <span class={value === undefined ? 'ui:text-muted-foreground' : ''}>{value ?? defaultName}</span>
    </Select.Trigger>
    <Select.Content>
      <Select.Item value={DEFAULT_OPTION}>
        {$t('site.theme.font.theme_default', { family: defaultName })}
      </Select.Item>

      {#each options as family (family)}
        <Select.Item value={family}>{family}</Select.Item>
      {/each}
    </Select.Content>
  </Select.Root>
</Field.Field>
