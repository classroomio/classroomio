<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import {
    currentOrgLimits,
    currentOrgPlan,
    isFreePlan,
    currentOrg,
    isOrgAdmin,
    isSecondaryWorkspace
  } from '$lib/utils/store/org';
  import HourglassIcon from '@lucide/svelte/icons/hourglass';
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import PlanCards from '$features/ui/plan-cards.svelte';
  import ReceiptIcon from '@lucide/svelte/icons/receipt';
  import { Button } from '@cio/ui/base/button';
  import { Progress } from '@cio/ui/base/progress';
  import * as Item from '@cio/ui/base/item';
  import { ExternalLinkIcon, HoverableItem } from '@cio/ui/custom/moving-icons';
  import { PLAN, PLAN_NAMES } from '@cio/utils/plans';
  import { getBillingUsageMeters, type BillingUsageResource } from '../utils/billing-usage-utils';

  const DASHBOARD_PLANS = ['STARTER', 'GROWTH', 'SCALE'] as const;

  const USAGE_LABEL_KEYS: Record<BillingUsageResource, string> = {
    students: 'settings.billing.usage.students',
    teamMembers: 'settings.billing.usage.team_members',
    academies: 'settings.billing.usage.academies',
    storageBytes: 'settings.billing.usage.storage'
  };

  let isRedirecting = $state(false);

  const hasBillingPortal = $derived($currentOrgPlan?.provider === 'polar' || $currentOrgPlan?.provider === 'lmz');
  const planName = $derived($currentOrgPlan?.planName ?? PLAN.BASIC);
  const planLabel = $derived(PLAN_NAMES[planName] ?? planName);
  const isLegacyPlan = $derived(planName === PLAN.EARLY_ADOPTER);
  const usageMeters = $derived(getBillingUsageMeters($currentOrgLimits));

  async function onOpenBilling() {
    try {
      if ($currentOrgPlan?.provider === 'polar') {
        const url = new URL('/api/polar/portal', window.location.origin);
        url.searchParams.set('orgId', $currentOrg.id);

        window.open(url.toString(), '_blank');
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

<div class="flex w-full flex-col gap-10 px-2">
  <div class="flex w-full max-w-[70ch] flex-col gap-4">
    <p class="text-md font-medium">{$t('settings.billing.manage')}</p>

    {#if $isSecondaryWorkspace}
      <Item.Root variant="outline">
        <Item.Media variant="icon">
          <ReceiptIcon />
        </Item.Media>
        <Item.Content>
          <Item.Description>
            {$t('account.workspaces.secondary_billing_notice', { primaryName: $currentOrg.name })}
          </Item.Description>
        </Item.Content>
      </Item.Root>
    {:else}
      <Item.Root variant="outline">
        <Item.Media variant="icon">
          <BadgeCheckIcon />
        </Item.Media>
        <Item.Content>
          <Item.Title>{$t('settings.billing.current_plan', { plan: planLabel })}</Item.Title>
          {#if isLegacyPlan}
            <Item.Description>{$t('settings.billing.legacy_plan')}</Item.Description>
          {/if}
        </Item.Content>
      </Item.Root>

      {#if $isFreePlan}
        <Item.Root variant="outline">
          <Item.Media variant="icon">
            <HourglassIcon />
          </Item.Media>
          <Item.Content>
            <Item.Description>{$t('settings.billing.active')}</Item.Description>
          </Item.Content>
        </Item.Root>
      {:else}
        <Item.Root variant="outline">
          <Item.Media variant="icon">
            <ReceiptIcon />
          </Item.Media>
          <Item.Content>
            <Item.Description>{$t('settings.billing.provider')}</Item.Description>
            {#if $isOrgAdmin === false}
              <Item.Description>{$t('settings.billing.admin_only')}</Item.Description>
            {/if}
          </Item.Content>
          {#if $isOrgAdmin && hasBillingPortal}
            <Item.Actions>
              <HoverableItem>
                {#snippet children(isHovered)}
                  <Button size="sm" variant="outline" onclick={onOpenBilling} loading={isRedirecting}>
                    <ExternalLinkIcon {isHovered} size={16} ariaHidden={true} />
                    {$t('settings.billing.open_billing')}
                  </Button>
                {/snippet}
              </HoverableItem>
            </Item.Actions>
          {/if}
        </Item.Root>
      {/if}
    {/if}

    {#if usageMeters.length > 0}
      <div class="flex flex-col gap-3" data-testid="billing-usage">
        <p class="text-md font-medium">{$t('settings.billing.usage.heading')}</p>
        <div class="grid grid-cols-1 gap-x-8 gap-y-3 md:grid-cols-2">
          {#each usageMeters as meter (meter.resource)}
            <div class="flex flex-col gap-1.5">
              <div class="flex items-center justify-between gap-3 text-sm">
                <span>{$t(USAGE_LABEL_KEYS[meter.resource])}</span>
                <span class="ui:text-muted-foreground tabular-nums">
                  {meter.limitLabel === null
                    ? $t('settings.billing.usage.unlimited', { used: meter.usedLabel })
                    : $t('settings.billing.usage.of_limit', { used: meter.usedLabel, limit: meter.limitLabel })}
                </span>
              </div>
              <Progress value={meter.percent} max={100} />
            </div>
          {/each}
        </div>
      </div>
    {/if}
  </div>

  {#if $isOrgAdmin && !$isSecondaryWorkspace}
    <div class="flex w-full flex-col gap-4" data-testid="billing-plans">
      <p class="text-md font-medium">{$t('settings.billing.plans_heading')}</p>
      <PlanCards showFree plans={DASHBOARD_PLANS} />
    </div>
  {/if}
</div>
