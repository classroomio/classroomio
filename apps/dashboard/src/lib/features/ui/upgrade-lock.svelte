<script lang="ts">
  import ZapIcon from '@lucide/svelte/icons/zap';
  import { Button } from '@cio/ui/base/button';
  import { PLAN_NAMES, getLowestPlanWithFeature, type PlanFeature } from '@cio/utils/plans';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    /** Hidden from screen readers when false, so entitled fields render nothing. */
    locked?: boolean;
    /** Names the cheapest plan that unlocks this feature in the button's label. */
    feature?: PlanFeature;
    className?: string;
  }

  let { locked = true, feature, className = '' }: Props = $props();

  const unlockingPlan = $derived(feature ? getLowestPlanWithFeature(feature) : null);
  const label = $derived(
    unlockingPlan
      ? $t('upgrade.unlock_with_plan', { plan: PLAN_NAMES[unlockingPlan] ?? unlockingPlan })
      : $t('upgrade.unlock_field')
  );
</script>

{#if locked}
  <Button
    variant="secondary"
    size="icon"
    class="size-6 shrink-0 text-blue-700 dark:text-white {className}"
    title={label}
    aria-label={label}
    onclick={openUpgradeModal}
  >
    <ZapIcon class="size-3.5" />
  </Button>
{/if}
