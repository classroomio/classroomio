<script lang="ts">
  import type { LearningPathLandingPageLabels, LearningPathPricingInfo, OrgLandingPageTheme } from './types';
  import { courseLandingTokens } from './course-landing-page.tokens';
  import { calcCourseDiscount } from './landing-page-utils';
  import { getCurrencyFormatter } from '@cio/utils/functions';
  import LandingButton from './landing-button.svelte';
  import CheckIcon from '@lucide/svelte/icons/check';

  interface Props {
    variant: OrgLandingPageTheme;
    pricing?: LearningPathPricingInfo;
    labels?: LearningPathLandingPageLabels;
  }

  let { variant, pricing, labels }: Props = $props();

  const t = $derived(courseLandingTokens(variant));

  const defaultFeatures = [
    'All courses unlocked in sequential order',
    'Full curriculum with lessons and exercises',
    'Permanent lifetime access'
  ];

  const features = $derived(pricing?.features && pricing.features.length > 0 ? pricing.features : defaultFeatures);
  const isFree = $derived(!pricing?.cost || pricing.cost <= 0);
  const currencyFormatter = $derived(getCurrencyFormatter(pricing?.currency ?? 'USD'));

  const discountedAmount = $derived(
    pricing?.showDiscount && pricing.discount && pricing.cost
      ? calcCourseDiscount(pricing.discount, pricing.cost, true)
      : null
  );

  const displayAmount = $derived(discountedAmount ?? pricing?.cost ?? 0);
  const formattedDisplayAmount = $derived(currencyFormatter.format(displayAmount));
  const formattedOriginalAmount = $derived(currencyFormatter.format(pricing?.originalCost ?? pricing?.cost ?? 0));
  const savingsPercent = $derived(
    pricing?.originalCost && pricing.originalCost > displayAmount
      ? Math.round(((pricing.originalCost - displayAmount) / pricing.originalCost) * 100)
      : null
  );
</script>

{#if pricing}
  <section id="pricing" class={t.sectionShell}>
    <div class={`${t.sectionInner} ui:flex ui:justify-center`}>
      <div class={`${t.pricingShell} ui:w-full ui:max-w-md`}>
        <div class={t.pricingHeader}>
          <span class={t.pricingEyebrow}>{labels?.pricingEyebrow ?? 'Enrollment'}</span>
          {#if isFree}
            {#if (labels?.enrollFreeLabel ?? labels?.freeLabel) !== ''}
              <span class={t.pricingAmount}>{labels?.enrollFreeLabel ?? labels?.freeLabel ?? 'Free'}</span>
            {/if}
          {:else}
            <div class="ui:flex ui:items-baseline ui:gap-3">
              <span class={t.pricingAmount}>{formattedDisplayAmount}</span>
              {#if discountedAmount !== null && pricing.originalCost}
                <span class={t.pricingDiscount}>{formattedOriginalAmount}</span>
              {/if}
            </div>
            {#if savingsPercent}
              <span class={t.pricingSavingsBadge}>Save {savingsPercent}%</span>
            {/if}
          {/if}
        </div>

        <ul class={t.pricingFeatures}>
          {#each features as feature}
            <li class={t.pricingFeature}>
              <CheckIcon class={`${t.pricingFeatureIcon} ui:size-4`} />
              <span>{feature}</span>
            </li>
          {/each}
        </ul>

        <LandingButton variant="primary" size="lg" href={pricing.ctaHref ?? '#enroll'} class={t.pricingCta}>
          {pricing.ctaLabel ?? labels?.enrollPathLabel ?? 'Enroll in this path'}
        </LandingButton>
      </div>
    </div>
  </section>
{/if}
