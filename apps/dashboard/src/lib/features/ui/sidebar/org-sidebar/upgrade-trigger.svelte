<script lang="ts">
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { CircularProgress } from '@cio/ui/custom/circular-progress';
  import { t } from '$lib/utils/functions/translations';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { PLAN, PLAN_NAMES } from '@cio/utils/plans';
  import { currentOrgMaxAudience, currentOrgPlan, nextUpgradePlan, studentUsage } from '$lib/utils/store/org';

  const USAGE_WARNING_PERCENT = 80;
  const PLANS_WITHOUT_USAGE_CARD: string[] = [PLAN.SCALE, PLAN.ENTERPRISE];

  const isHidden = $derived(PLANS_WITHOUT_USAGE_CARD.includes($currentOrgPlan?.planName ?? ''));

  const studentCount = $derived($studentUsage?.used ?? 0);
  const studentLimit = $derived($studentUsage?.limit ?? $currentOrgMaxAudience);
  const usagePercent = $derived.by(() => {
    if (!(studentLimit > 0) || !Number.isFinite(studentLimit)) return 0;

    return Math.min(100, (studentCount / studentLimit) * 100);
  });
  const isNearLimit = $derived(usagePercent >= USAGE_WARNING_PERCENT);
  const progressClass = $derived(isNearLimit ? 'stroke-red-500' : 'stroke-black dark:stroke-white');
  const countClass = $derived(isNearLimit ? 'text-red-500' : 'ui:text-muted-foreground');
  const nextPlanName = $derived($nextUpgradePlan ? PLAN_NAMES[$nextUpgradePlan] : '');
  const upgradeLabel = $derived(
    $nextUpgradePlan ? $t('org_navigation.upgrade_to_plan', { plan: nextPlanName }) : $t('org_navigation.plan_usage')
  );
  const studentCountLabel = $derived(studentCount.toLocaleString('en-US'));
  const studentLimitLabel = $derived(studentLimit.toLocaleString('en-US'));
  const isUnlimited = $derived(!Number.isFinite(studentLimit) || studentLimit >= Number.MAX_SAFE_INTEGER);
  const upgradeCount = $derived(
    isUnlimited
      ? $t('org_navigation.unlimited_students', { studentCount: studentCountLabel })
      : $t('org_navigation.upgrade_students', { studentCount: studentCountLabel, studentLimit: studentLimitLabel })
  );
  const upgradeAccessibleLabel = $derived(`${upgradeLabel} ${upgradeCount}`);
</script>

{#if !isHidden}
  <Sidebar.Menu>
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        data-sidebar="upgrade-trigger"
        data-slot="upgrade-trigger"
        data-testid="org-sidebar-upgrade"
        type="button"
        aria-label={upgradeAccessibleLabel}
        tooltipContent={upgradeAccessibleLabel}
        class="ui:bg-background ui:border-border h-auto min-h-10 items-center gap-2.5 rounded-md border px-3 py-2 text-black dark:text-white"
        onclick={() => ($nextUpgradePlan ? openUpgradeModal() : undefined)}
        disabled={!$nextUpgradePlan}
      >
        <CircularProgress
          value={usagePercent}
          size={16}
          strokeWidth={2.5}
          {progressClass}
          trackClass="stroke-black/15 dark:stroke-white/20"
        />
        <div class="ui:group-data-[collapsible=icon]:hidden flex min-w-0 flex-col gap-0.5 leading-tight">
          <span class="text-sm font-medium whitespace-nowrap">{upgradeLabel}</span>
          <span class={['text-xs whitespace-nowrap tabular-nums', countClass]}>{upgradeCount}</span>
        </div>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  </Sidebar.Menu>
{/if}
