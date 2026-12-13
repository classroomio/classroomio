<script lang="ts">
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { CircularProgress } from '@cio/ui/custom/circular-progress';
  import { t } from '$lib/utils/functions/translations';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { PLAN_NAMES } from '@cio/utils/plans';
  import { formatCompactCount } from '@cio/utils/functions';
  import { currentOrgMaxAudience, nextUpgradePlan, studentUsage } from '$lib/utils/store/org';

  const USAGE_WARNING_PERCENT = 80;

  const studentCount = $derived($studentUsage?.used ?? 0);
  const studentLimit = $derived($studentUsage?.limit ?? $currentOrgMaxAudience);
  const usagePercent = $derived.by(() => {
    if (!(studentLimit > 0) || !Number.isFinite(studentLimit)) return 0;

    return Math.min(100, (studentCount / studentLimit) * 100);
  });
  const isNearLimit = $derived(usagePercent >= USAGE_WARNING_PERCENT);
  const progressClass = $derived(isNearLimit ? 'stroke-red-500' : 'stroke-black dark:stroke-white');
  const countClass = $derived(isNearLimit ? 'text-red-500' : 'text-black dark:text-white');
  const nextPlanName = $derived($nextUpgradePlan ? PLAN_NAMES[$nextUpgradePlan] : '');
  const upgradeLabel = $derived(
    $nextUpgradePlan ? $t('org_navigation.upgrade_to_plan', { plan: nextPlanName }) : $t('org_navigation.plan_usage')
  );
  const studentCountLabel = $derived(formatCompactCount(studentCount));
  const studentLimitLabel = $derived(formatCompactCount(studentLimit));
  const isUnlimited = $derived(!Number.isFinite(studentLimit));
  const upgradeCount = $derived(
    isUnlimited
      ? $t('org_navigation.unlimited_students', { studentCount: studentCountLabel })
      : $t('org_navigation.upgrade_students', { studentCount: studentCountLabel, studentLimit: studentLimitLabel })
  );
  const upgradeAccessibleLabel = $derived(`${upgradeLabel} ${upgradeCount}`);
</script>

<Sidebar.Menu>
  <Sidebar.MenuItem>
    <Sidebar.MenuButton
      data-sidebar="upgrade-trigger"
      data-slot="upgrade-trigger"
      data-testid="org-sidebar-upgrade"
      type="button"
      aria-label={upgradeAccessibleLabel}
      tooltipContent={upgradeAccessibleLabel}
      class="ui:bg-background h-10 rounded-md px-3 text-black shadow-sm dark:text-white"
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
      <span class="ui:group-data-[collapsible=icon]:hidden truncate font-medium">{upgradeLabel}</span>
      <span class={['ui:group-data-[collapsible=icon]:hidden ml-auto text-xs font-medium tabular-nums', countClass]}>
        {upgradeCount}
      </span>
    </Sidebar.MenuButton>
  </Sidebar.MenuItem>
</Sidebar.Menu>
