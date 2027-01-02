<script lang="ts">
  import LockIcon from '@lucide/svelte/icons/lock';
  import * as Select from '@cio/ui/base/select';
  import { t } from '$lib/utils/functions/translations';
  import { KB_PRIVATE_DESTINATION, kbSpaceReaderLabelKey } from '../utils/kb-space-utils';
  import type { KbSpace } from '../utils/types';

  interface Props {
    /** `private` or a space id. */
    value: string;
    spaces: KbSpace[];
    disabled?: boolean;
    onValueChange?: (value: string) => void;
  }

  let { value = $bindable(), spaces, disabled = false, onValueChange }: Props = $props();

  const selectedSpace = $derived(spaces.find((space) => space.id === value) ?? null);
</script>

<Select.Root type="single" bind:value {disabled} {onValueChange}>
  <Select.Trigger size="sm" class="h-8 w-full max-w-none text-[13px]" aria-label={$t('kb.templates.destination.label')}>
    <span class="flex min-w-0 items-center gap-1.5">
      <span class="ui:text-muted-foreground shrink-0">{$t('kb.templates.destination.label')}</span>
      {#if selectedSpace}
        <span class="shrink-0 leading-none" aria-hidden="true">{selectedSpace.icon ?? '📁'}</span>
        <span class="truncate">{selectedSpace.name}</span>
      {:else}
        <LockIcon size={12} class="shrink-0" />
        <span class="truncate">{$t('kb.templates.destination.private')}</span>
      {/if}
    </span>
  </Select.Trigger>
  <Select.Content align="end" class="min-w-64">
    <Select.Item value={KB_PRIVATE_DESTINATION} label={$t('kb.templates.destination.private')}>
      <span class="flex w-full min-w-0 items-center gap-2">
        <LockIcon size={14} class="shrink-0" />
        <span class="truncate">{$t('kb.templates.destination.private')}</span>
        <span class="ui:text-muted-foreground ml-auto shrink-0 text-xs">
          {$t('kb.templates.destination.private_hint')}
        </span>
      </span>
    </Select.Item>
    {#if spaces.length > 0}
      <Select.Separator />
    {/if}
    {#each spaces as space (space.id)}
      <Select.Item value={space.id} label={space.name}>
        <span class="flex w-full min-w-0 items-center gap-2">
          <span class="w-3.5 shrink-0 text-center leading-none" aria-hidden="true">{space.icon ?? '📁'}</span>
          <span class="truncate">{space.name}</span>
          <span class="ui:text-muted-foreground ml-auto shrink-0 text-xs">
            {$t(kbSpaceReaderLabelKey(space.visibility))}
          </span>
        </span>
      </Select.Item>
    {/each}
  </Select.Content>
</Select.Root>
