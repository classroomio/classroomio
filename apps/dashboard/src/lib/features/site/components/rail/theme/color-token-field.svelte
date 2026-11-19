<script lang="ts">
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import { t } from '$lib/utils/functions/translations';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { FieldDraft } from '@cio/ui/hooks/field-draft.svelte';
  import { isHexColor, toColorInputValue } from './theme-utils';

  interface Props {
    label: string;
    value?: string;
    fallback: string;
    onchange: (value: string | undefined) => boolean;
  }

  let { label, value, fallback, onchange }: Props = $props();

  const hexDraft = new FieldDraft<string>({
    value: () => value ?? '',
    format: (stored) => stored,
    parse: (text) => {
      const trimmed = text.trim();

      return trimmed === '' || isHexColor(trimmed) ? trimmed : undefined;
    },
    onChange: (next) => commit(next === '' ? undefined : next)
  });

  const isInvalid = $derived(hexDraft.draft.trim() !== '' && !isHexColor(hexDraft.draft.trim()));
  const placeholder = $derived(isHexColor(fallback) ? fallback : $t('site.theme.color.theme_default'));

  function commit(next: string | undefined) {
    if (onchange(next)) return;

    hexDraft.draft = value ?? '';
  }
</script>

<Field.Field data-invalid={isInvalid}>
  <div class="flex items-center justify-between gap-2">
    <Field.Label>{label}</Field.Label>

    {#if value !== undefined}
      <Button
        variant="secondary"
        size="icon-xs"
        aria-label={$t('site.theme.reset_token', { label })}
        onclick={() => commit(undefined)}
      >
        <RotateCcwIcon />
      </Button>
    {/if}
  </div>

  <div class="flex items-center gap-2">
    <span
      class="ui:border-input relative size-9 shrink-0 overflow-hidden rounded-md border"
      style="background: {value ?? fallback};"
    >
      <input
        type="color"
        aria-label={label}
        value={toColorInputValue(value ?? fallback)}
        oninput={(event) => commit(event.currentTarget.value)}
        class="absolute inset-0 size-full cursor-pointer opacity-0"
      />
    </span>

    <Input
      class="min-w-0 flex-1 font-mono"
      value={hexDraft.draft}
      {placeholder}
      aria-label={label}
      aria-invalid={isInvalid}
      oninput={(event) => hexDraft.input(event.currentTarget.value)}
    />
  </div>

  {#if isInvalid}
    <Field.Error>{$t('site.theme.color.invalid')}</Field.Error>
  {/if}
</Field.Field>
