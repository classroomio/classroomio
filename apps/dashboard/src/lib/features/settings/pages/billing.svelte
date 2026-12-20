<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { isOrgAdmin, isSecondaryOrganization } from '$lib/utils/store/org';
  import PlanCards from '$features/ui/plan-cards.svelte';
  import PlanBanner from '../components/plan-banner.svelte';

  const DASHBOARD_PLANS = ['STARTER', 'GROWTH', 'SCALE'] as const;
  const PLAN_CARDS_ID = 'plans';

  function showPlans() {
    document.getElementById(PLAN_CARDS_ID)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
</script>

<div class="flex w-full flex-col gap-10 px-2">
  <PlanBanner onShowPlans={showPlans} />

  {#if $isOrgAdmin && !$isSecondaryOrganization}
    <div id={PLAN_CARDS_ID} class="flex w-full scroll-mt-6 flex-col gap-4" data-testid="billing-plans">
      <p class="text-md font-medium">{$t('settings.billing.plans_heading')}</p>
      <PlanCards showFree plans={DASHBOARD_PLANS} />
    </div>
  {/if}
</div>
