<script lang="ts">
  import { Badge } from '../../base/badge';
  import { PremiumIcon } from '../moving-icons';

  interface Props {
    isYearly?: boolean;
    monthlyLabel?: string;
    yearlyLabel?: string;
    saveLabel?: string;
    onToggle?: (isYearly: boolean) => void;
  }

  let {
    isYearly = $bindable(false),
    monthlyLabel = 'Monthly',
    yearlyLabel = 'Annually',
    saveLabel = 'Save 2 months',
    onToggle
  }: Props = $props();

  let isYearlyHovered = $state(false);

  function handleToggle(value: boolean) {
    isYearly = value;
    onToggle?.(value);
  }
</script>

{#snippet period_button(isActive: boolean, isMonth: boolean)}
  <button
    type="button"
    aria-pressed={isActive}
    class="ui:inline-flex ui:cursor-pointer ui:items-center ui:gap-2 ui:rounded-full ui:py-1 ui:text-sm ui:font-medium ui:transition-all ui:duration-500 ui:ease-in-out {isMonth ||
    !saveLabel
      ? 'ui:px-3'
      : 'ui:pl-3 ui:pr-1'} {isActive
      ? 'ui:bg-gray-200 ui:text-gray-900'
      : 'ui:text-muted-foreground ui:hover:text-accent-foreground'}"
    onclick={() => handleToggle(isMonth ? false : true)}
    onmouseenter={() => (isYearlyHovered = !isMonth)}
    onmouseleave={() => (isYearlyHovered = false)}
  >
    {isMonth ? monthlyLabel : yearlyLabel}
    {#if !isMonth && saveLabel}
      <Badge
        variant="default"
        class="ui:bg-linear-to-r ui:from-pink-500 ui:to-orange-500 ui:rounded-full ui:border-0 ui:px-2 ui:py-0.5"
      >
        <PremiumIcon size={8} isHovered={isYearlyHovered} class="ui:text-white! ui:mr-1" />
        <span class="ui:text-[10px] ui:font-bold ui:text-white ui:whitespace-nowrap">{saveLabel}</span>
      </Badge>
    {/if}
  </button>
{/snippet}

<div
  class="ui:relative ui:z-10 ui:mx-auto ui:flex ui:w-fit ui:max-w-full ui:items-center ui:rounded-full ui:border ui:p-1 ui:bg-white ui:dark:bg-slate-950 ui:dark:border-slate-800"
>
  {@render period_button(!isYearly, true)}

  {@render period_button(isYearly, false)}
</div>
