<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import LockIcon from '@lucide/svelte/icons/lock';
  import HardDriveIcon from '@lucide/svelte/icons/hard-drive';
  import {
    CLOUD_PLANS,
    EXTRA_STORAGE_ADDON,
    EXTRA_STORAGE_ADDON_PRODUCT_ID,
    PLAN,
    PLAN_NAMES,
    canBuyExtraStorage,
    formatStorageBytes
  } from '@cio/utils/plans';

  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { findPrimaryManagedOrg } from '$features/org/utils/add-organization-utils';
  import PlanDowngradeDialog from '$features/ui/plan-downgrade-dialog.svelte';
  import { getDowngradePath } from '$features/ui/utils/plan-downgrade-utils';
  import { buildAddonCheckoutUrl, buildPolarPortalUrl } from '../utils/billing-portal-utils';
  import {
    currentOrg,
    currentOrgLimits,
    currentOrgPlan,
    isOrgAdmin,
    isSecondaryOrganization,
    managedOrgs
  } from '$lib/utils/store/org';
  import {
    getBillingUsageMeters,
    getPlanBannerAction,
    getPlanBannerTheme,
    getPlanPriceLine,
    type BillingUsageResource
  } from '../utils/billing-usage-utils';

  interface Props {
    onShowPlans: () => void;
  }

  let { onShowPlans }: Props = $props();

  const USAGE_LABEL_KEYS: Record<BillingUsageResource, string> = {
    students: 'settings.billing.usage.students',
    teamMembers: 'settings.billing.usage.team_members',
    academies: 'settings.billing.usage.academies',
    storageBytes: 'settings.billing.usage.storage'
  };

  const ENTERPRISE_SALES_LINK = CLOUD_PLANS.ENTERPRISE.CTA.DASHBOARD_LINK;

  let isRedirecting = $state(false);
  let isDowngradeOpen = $state(false);

  const planName = $derived($currentOrgPlan?.planName ?? PLAN.BASIC);
  const planLabel = $derived(PLAN_NAMES[planName] ?? planName);
  const theme = $derived(getPlanBannerTheme(planName));
  const priceLine = $derived(getPlanPriceLine(planName, $currentOrgPlan?.billingInterval));
  const usageMeters = $derived(getBillingUsageMeters($currentOrgLimits));
  const action = $derived(
    getPlanBannerAction({
      planName,
      provider: $currentOrgPlan?.provider,
      subscriptionId: $currentOrgPlan?.subscriptionId,
      canPurchase: $isOrgAdmin === true && !$isSecondaryOrganization
    })
  );
  const freeDowngradePath = $derived(
    getDowngradePath({
      currentPlanName: planName,
      provider: $currentOrgPlan?.provider,
      customerId: $currentOrgPlan?.customerId,
      isAdmin: $isOrgAdmin === true,
      isSecondaryOrganization: $isSecondaryOrganization
    })
  );
  const canBuyStorage = $derived(
    $isOrgAdmin === true &&
      !$isSecondaryOrganization &&
      canBuyExtraStorage(planName) &&
      Boolean(EXTRA_STORAGE_ADDON_PRODUCT_ID)
  );
  const extraStorageAmount = formatStorageBytes(EXTRA_STORAGE_ADDON.AMOUNT);
  const primaryOrgName = $derived(findPrimaryManagedOrg($currentOrg, $managedOrgs)?.name ?? $currentOrg.name);
  const footnote = $derived.by(() => {
    if ($isSecondaryOrganization)
      return $t('account.organizations.secondary_billing_notice', { primaryName: primaryOrgName });
    if ($isOrgAdmin === false) return $t('settings.billing.admin_only');
    if (planName === PLAN.BASIC) return $t('settings.billing.banner.footer_free');
    if (action === 'contact') return $t('settings.billing.banner.footer_contract');

    return $t('settings.billing.banner.footer_paid');
  });
  const themeStyle = $derived(
    [
      `--banner-bg: ${theme.background}`,
      `--banner-fg: ${theme.foreground}`,
      `--banner-label: ${theme.label}`,
      `--banner-muted: ${theme.muted}`,
      `--banner-track: ${theme.track}`,
      `--banner-fill: ${theme.fill}`,
      `--banner-rule: ${theme.rule}`
    ].join('; ')
  );

  function buyExtraStorage() {
    const returnTo = `${window.location.pathname}${window.location.search}`;

    window.location.href = buildAddonCheckoutUrl('extra-storage', $currentOrg.id, returnTo, window.location.origin);
  }

  function openDowngrade() {
    isDowngradeOpen = true;
  }

  function closeDowngrade() {
    isDowngradeOpen = false;
  }

  function confirmDowngrade() {
    isDowngradeOpen = false;

    if (freeDowngradePath === 'portal') {
      window.open(buildPolarPortalUrl($currentOrg.id, window.location.origin), '_blank');
    }
  }

  async function openBillingPortal() {
    try {
      if ($currentOrgPlan?.provider === 'polar') {
        window.open(buildPolarPortalUrl($currentOrg.id, window.location.origin), '_blank');
      }

      if ($currentOrgPlan?.provider === 'lmz') {
        isRedirecting = true;
        const url = new URL('/api/lmz/subscription', window.location.origin);
        url.searchParams.set('subscriptionId', $currentOrgPlan?.subscriptionId || '');

        const response = await fetch(url.toString());
        const result = await response.json();

        isRedirecting = false;

        window.open(result.customerPortal, '_blank');
      }
    } catch (error) {
      isRedirecting = false;

      console.error(error);
      snackbar.error($t('settings.billing.error'));
    }
  }
</script>

<section class="plan-banner" style={themeStyle} data-testid="billing-plan-banner" data-theme={theme.name}>
  <div class="flex flex-wrap items-end justify-between gap-5">
    <div class="flex flex-col gap-2">
      <p class="plan-banner-label">{$t('settings.billing.banner.label')}</p>
      <h2 class="plan-banner-name">{planLabel}</h2>
      <p class="plan-banner-muted text-[15px]">{$t(priceLine.key, { price: priceLine.price ?? '' })}</p>
    </div>

    {#if action !== 'none'}
      <div class="flex flex-wrap items-center gap-5">
        {#if action === 'upgrade'}
          <Button size="lg" variant={theme.button} onclick={onShowPlans}>
            {$t('settings.billing.banner.upgrade')}
          </Button>
        {/if}
        {#if action === 'manage' || action === 'change'}
          <button
            type="button"
            class="cursor-pointer text-sm font-medium text-(--banner-fg)! underline underline-offset-4"
            onclick={onShowPlans}
          >
            {$t('settings.billing.banner.change_plan')}
          </button>
        {/if}
        {#if action === 'manage' || action === 'portal'}
          <Button size="lg" variant={theme.button} onclick={openBillingPortal} loading={isRedirecting}>
            <ExternalLinkIcon class="size-3.5!" aria-hidden="true" />
            {$t('settings.billing.banner.open_portal')}
          </Button>
        {/if}
        {#if action === 'contact'}
          <Button
            variant="link"
            class="h-auto cursor-pointer p-0 text-sm font-medium text-(--banner-fg)! underline underline-offset-4"
            href={ENTERPRISE_SALES_LINK}
            target="_blank"
            rel="noopener noreferrer"
          >
            {$t('settings.billing.banner.contact')}
          </Button>
        {/if}
        {#if freeDowngradePath !== 'none'}
          <button
            type="button"
            class="cursor-pointer text-sm font-medium text-(--banner-fg)! underline underline-offset-4"
            data-testid="billing-downgrade-free"
            onclick={openDowngrade}
          >
            {$t('settings.billing.banner.downgrade_free')}
          </button>
        {/if}
      </div>
    {/if}
  </div>

  {#if usageMeters.length > 0}
    <div class="plan-banner-meters" data-testid="billing-usage">
      {#each usageMeters as meter (meter.resource)}
        <div class="flex flex-col gap-2.5">
          <div class="flex justify-between gap-2 text-[13px]">
            <span>{$t(USAGE_LABEL_KEYS[meter.resource])}</span>
            <span class="plan-banner-muted tabular-nums">
              {meter.limitLabel === null
                ? $t('settings.billing.banner.unlimited')
                : $t('settings.billing.usage.of_limit', { used: meter.usedLabel, limit: meter.limitLabel })}
            </span>
          </div>
          <div
            class="plan-banner-track"
            role="progressbar"
            aria-label={$t(USAGE_LABEL_KEYS[meter.resource])}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={meter.percent}
          >
            {#if meter.limit !== null && meter.used > 0}
              <div class="plan-banner-fill" style:width="{meter.percent}%"></div>
            {/if}
          </div>
        </div>
      {/each}
    </div>
  {/if}

  {#if canBuyStorage}
    <div class="flex flex-wrap items-center justify-between gap-3" data-testid="billing-extra-storage">
      <p class="plan-banner-muted text-[13px]">
        {$t('settings.billing.banner.add_storage_hint', { amount: extraStorageAmount })}
      </p>
      <Button size="sm" variant="secondary" testId="billing-add-storage" onclick={buyExtraStorage}>
        <HardDriveIcon class="size-3.5!" aria-hidden="true" />
        {$t('settings.billing.banner.add_storage', {
          amount: extraStorageAmount,
          price: EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD
        })}
      </Button>
    </div>
  {/if}

  <div class="plan-banner-footer">
    <LockIcon class="custom size-3.5 shrink-0" aria-hidden="true" />
    <span>{footnote}</span>
  </div>
</section>

{#if isDowngradeOpen && freeDowngradePath !== 'none'}
  <PlanDowngradeDialog
    open
    currentPlanName={planName}
    targetPlanName={PLAN.BASIC}
    confirmKind={freeDowngradePath}
    isPlanBilledByPolar={$currentOrgPlan?.provider === 'polar'}
    onConfirm={confirmDowngrade}
    onCancel={closeDowngrade}
  />
{/if}

<style>
  .plan-banner {
    --primary: #0233bd;
    --primary-foreground: #ffffff;
    --secondary: #f4f4f5;
    --secondary-foreground: #17140f;
    display: flex;
    flex-direction: column;
    gap: 32px;
    width: 100%;
    padding: 32px;
    border-radius: 16px;
    background: var(--banner-bg);
    color: var(--banner-fg);
  }

  .plan-banner-label {
    color: var(--banner-label);
    font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: 12px;
    font-weight: 500;
    letter-spacing: 0.12em;
    text-transform: uppercase;
  }

  .plan-banner-name {
    font-size: 44px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.04em;
  }

  .plan-banner-muted {
    color: var(--banner-muted);
  }

  .plan-banner-meters {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
    gap: 24px;
  }

  .plan-banner-track {
    height: 8px;
    border-radius: 999px;
    background: var(--banner-track);
  }

  .plan-banner-fill {
    height: 8px;
    min-width: 8px;
    border-radius: 999px;
    background: var(--banner-fill);
  }

  .plan-banner-footer {
    display: flex;
    align-items: center;
    gap: 8px;
    padding-top: 16px;
    border-top: 1px solid var(--banner-rule);
    color: var(--banner-muted);
    font-size: 13px;
  }
</style>
