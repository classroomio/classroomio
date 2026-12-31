<script lang="ts">
  import ZapIcon from '@lucide/svelte/icons/zap';
  import { cn } from '../../tools';
  import type { AddBlockChoice } from './types';

  interface Props {
    choice: AddBlockChoice;
    compact?: boolean;
    hideLabelOnMobile?: boolean;
    hideLabel?: boolean;
    newLabel?: string;
    testId?: string;
    onSelect: (type: string) => void;
  }

  let {
    choice,
    compact = false,
    hideLabelOnMobile = false,
    hideLabel = false,
    newLabel,
    testId,
    onSelect
  }: Props = $props();

  const ChoiceIcon = $derived(choice.icon);
  const accessibleLabel = $derived(choice.upgradeLabel ? `${choice.label}, ${choice.upgradeLabel}` : choice.label);
</script>

<button
  type="button"
  class={cn(
    'ui:text-muted-foreground ui:hover:bg-muted ui:hover:text-primary ui:relative ui:flex ui:flex-col ui:items-center ui:gap-0.5 ui:font-medium ui:transition ui:active:scale-95',
    compact
      ? 'ui:rounded-lg ui:px-2.5 ui:py-1 ui:text-[10px]'
      : 'ui:mx-1 ui:cursor-pointer ui:rounded-md ui:px-2.5 ui:py-1.5 ui:text-[12px]'
  )}
  onclick={() => onSelect(choice.type)}
  title={accessibleLabel}
  aria-label={accessibleLabel}
  data-testid={testId}
>
  <ChoiceIcon size={14} class="custom" />
  {#if choice.upgradeLabel}
    <ZapIcon size={12} class="custom ui:text-primary ui:absolute ui:top-1.5 ui:right-1" />
  {/if}
  <span class={cn(hideLabel ? 'ui:hidden' : hideLabelOnMobile && 'ui:hidden ui:sm:inline')}>{choice.label}</span>
  {#if choice.isNew && newLabel}
    <span
      class="ui:bg-primary ui:text-primary-foreground ui:absolute ui:-top-1.5 ui:left-1/2 ui:-translate-x-1/2 ui:rounded-full ui:px-1 ui:text-[8px] ui:leading-[12px] ui:font-semibold"
      >{newLabel}</span
    >
  {/if}
</button>
