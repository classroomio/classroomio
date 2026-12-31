<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import { Badge } from '../../base/badge';
  import { Button } from '../../base/button';
  import { HoverableItem, PremiumIcon } from '../moving-icons';
  import type { PlanData } from './types';
  import { cn } from '../../tools';

  interface Props {
    plan: PlanData;
    isPopular?: boolean;
    isYearlyPlan?: boolean;
    isLoadingPlan?: string | null;
    planName: string;
    handleClick?: ((plan: PlanData, planName: string) => void) | (() => void);
    popularLabel?: string;
    perOrgLabel?: string;
    priceLabel?: string;
    priceSuffix?: string;
    priceNote?: string;
    ctaLabel?: string;
    isDisabled?: boolean;
    className?: string;
  }

  let {
    className,
    plan,
    isPopular = false,
    isYearlyPlan = false,
    isLoadingPlan = null,
    planName,
    handleClick = () => {},
    popularLabel = 'Popular',
    perOrgLabel = 'Per organization',
    priceLabel = '',
    priceSuffix = '',
    priceNote = '',
    ctaLabel = plan.CTA.DASHBOARD_LABEL,
    isDisabled = plan.CTA.IS_DISABLED
  }: Props = $props();

  const isLoading = $derived(isLoadingPlan === planName);
</script>

<div
  class={cn(
    'ui:relative ui:flex ui:max-w-sm ui:flex-col ui:rounded-lg ui:border ui:border-border ui:bg-card ui:p-5 ui:sm:p-6',
    className
  )}
>
  {#if isPopular}
    <Badge
      variant="default"
      class="ui:absolute ui:-top-3 ui:left-1/2 ui:-translate-x-1/2 ui:bg-linear-to-r ui:from-pink-500 ui:to-orange-500 ui:px-4 ui:py-1"
    >
      {popularLabel}
    </Badge>
  {/if}

  <!-- Plan Header -->
  <div class="ui:mb-5">
    <h3 class="ui:mb-3 ui:text-xl ui:font-bold ui:tracking-tight ui:text-foreground">
      {plan.NAME}
    </h3>
    <div class="ui:mb-1 ui:flex ui:flex-wrap ui:items-baseline ui:gap-x-1.5 ui:gap-y-0.5">
      <span class="ui:text-2xl ui:font-semibold ui:whitespace-nowrap ui:text-foreground">
        {priceLabel || `${plan.PRICE.CURRENCY}${isYearlyPlan ? plan.PRICE.YEARLY : plan.PRICE.MONTHLY}`}
      </span>
      {#if priceSuffix && !priceLabel && !plan.PRICE.IS_PREMIUM}
        <span class="ui:text-sm ui:font-medium ui:text-muted-foreground">{priceSuffix}</span>
      {/if}
      {#if priceNote && !priceLabel && !plan.PRICE.IS_PREMIUM}
        <span class="ui:w-full ui:text-xs ui:font-medium ui:text-muted-foreground">{priceNote}</span>
      {/if}
    </div>
    <p class="ui:text-sm ui:font-medium ui:text-muted-foreground">{perOrgLabel}</p>
  </div>

  <!-- CTA Button -->
  <div class="ui:mb-4">
    <HoverableItem>
      {#snippet children(isHovered: boolean)}
        <Button
          variant={isPopular ? 'default' : 'outline'}
          class="ui:h-auto ui:min-h-12 ui:w-full ui:whitespace-normal ui:py-3 ui:text-center ui:text-base ui:leading-tight ui:transition-all"
          disabled={isDisabled || isLoading}
          loading={isLoading}
          onclick={() => {
            if (isLoading) return;
            handleClick(plan, planName);
          }}
        >
          {#if isPopular}
            <PremiumIcon size={18} {isHovered} class="ui:mr-2 ui:shrink-0" />
          {/if}
          <span class="ui:line-clamp-2">{ctaLabel}</span>
        </Button>
      {/snippet}
    </HoverableItem>
  </div>

  <!-- Features List -->
  <div class="ui:flex-1">
    <p class="ui:mb-4 ui:text-sm ui:font-semibold ui:text-foreground">What's included:</p>
    <ul class="ui:space-y-2">
      {#each plan.FEATURES as feature}
        <li class="ui:flex ui:items-start ui:gap-3">
          <div class="ui:mt-1 ui:flex ui:size-5 ui:shrink-0 ui:items-center ui:justify-center ui:rounded-full">
            <CheckIcon class="ui:size-3.5" />
          </div>
          <span class="ui:text-sm ui:leading-relaxed ui:text-muted-foreground">
            {feature}
            {#if plan.FEATURE_NOTES?.[feature]}
              <span class="ui:block ui:text-xs ui:leading-snug ui:text-muted-foreground/80">
                {plan.FEATURE_NOTES[feature]}
              </span>
            {/if}
          </span>
        </li>
      {/each}
    </ul>
  </div>
</div>
