<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { PLAN, PLAN_NAMES } from '@cio/utils/plans';

  import { t } from '$lib/utils/functions/translations';
  import { currentOrgLimits } from '$lib/utils/store/org';
  import {
    SUPPORT_EMAIL_LINK,
    getPlanDowngradeImpact,
    type DowngradeLimitResource
  } from './utils/plan-downgrade-utils';

  type ConfirmKind = 'portal' | 'contact_support';

  interface Props {
    open: boolean;
    currentPlanName: string;
    targetPlanName: string;
    confirmKind: ConfirmKind;
    isPlanBilledByPolar: boolean;
    onConfirm: () => void;
    onCancel: () => void;
  }

  let { open, currentPlanName, targetPlanName, confirmKind, isPlanBilledByPolar, onConfirm, onCancel }: Props =
    $props();

  const RESOURCE_LABEL_KEYS: Record<DowngradeLimitResource, string> = {
    students: 'pricing.modal.downgrade.resource.students',
    teamMembers: 'pricing.modal.downgrade.resource.team_members',
    courses: 'pricing.modal.downgrade.resource.courses',
    templates: 'pricing.modal.downgrade.resource.templates',
    academies: 'pricing.modal.downgrade.resource.organizations',
    storageBytes: 'pricing.modal.downgrade.resource.storage'
  };

  const impact = $derived(getPlanDowngradeImpact(currentPlanName, targetPlanName, $currentOrgLimits));
  const targetLabel = $derived(PLAN_NAMES[targetPlanName] ?? targetPlanName);
  const currentLabel = $derived(PLAN_NAMES[currentPlanName] ?? currentPlanName);
  const isMoveToFree = $derived(targetPlanName === PLAN.BASIC);

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen) onCancel();
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content
    overlayClass="ui:z-dialog-elevated!"
    class="ui:z-dialog-elevated! max-h-[90dvh] max-w-[min(600px,96vw)]! overflow-y-auto"
    data-testid="plan-downgrade-dialog"
  >
    <Dialog.Header>
      <Dialog.Title>{$t('pricing.modal.downgrade.title', { plan: targetLabel })}</Dialog.Title>
      <Dialog.Description>
        {$t('pricing.modal.downgrade.intro', { plan: targetLabel, current: currentLabel })}
      </Dialog.Description>
    </Dialog.Header>

    <div class="flex flex-col gap-4 text-sm">
      {#if impact.overages.length > 0}
        <div class="flex flex-col gap-2">
          <p class="font-medium">{$t('pricing.modal.downgrade.overages_heading', { plan: targetLabel })}</p>
          <ul class="flex flex-col gap-1" data-testid="plan-downgrade-overages">
            {#each impact.overages as overage (overage.resource)}
              <li class="flex justify-between gap-3">
                <span>{$t(RESOURCE_LABEL_KEYS[overage.resource])}</span>
                <span class="ui:text-muted-foreground tabular-nums">
                  {$t('pricing.modal.downgrade.overage', {
                    used: overage.usedLabel,
                    limit: overage.newLimitLabel,
                    plan: targetLabel
                  })}
                </span>
              </li>
            {/each}
          </ul>
        </div>
      {:else}
        <p>{$t('pricing.modal.downgrade.no_overages', { plan: targetLabel })}</p>
      {/if}

      {#if impact.lostFeatures.length > 0}
        <div class="flex flex-col gap-2">
          <p class="font-medium">{$t('pricing.modal.downgrade.features_heading')}</p>
          <ul class="list-disc pl-5" data-testid="plan-downgrade-features">
            {#each impact.lostFeatures as feature (feature)}
              <li>{$t(`pricing.modal.downgrade.feature.${feature}`)}</li>
            {/each}
          </ul>
        </div>
      {/if}

      <div class="flex flex-col gap-2">
        <p class="font-medium">{$t('pricing.modal.downgrade.what_happens_heading')}</p>
        <ul class="ui:text-muted-foreground list-disc pl-5">
          <li>{$t('pricing.modal.downgrade.keep_data')}</li>
          {#if impact.locksOrganizations}
            <li>{$t('pricing.modal.downgrade.organization_lock', { plan: targetLabel })}</li>
          {/if}
          {#if impact.lostFeatures.length > 0}
            <li>{$t('pricing.modal.downgrade.features_off', { plan: targetLabel })}</li>
          {/if}
          <li>{$t('pricing.modal.downgrade.addons_note', { plan: targetLabel })}</li>
        </ul>
      </div>

      {#if confirmKind === 'portal' && !isPlanBilledByPolar}
        <div class="flex flex-col gap-1" data-testid="plan-downgrade-manual-note">
          <p>{$t('pricing.modal.downgrade.portal_note_manual', { plan: targetLabel, current: currentLabel })}</p>
          <Button size="sm" variant="link" class="h-auto! w-fit p-0!" href={SUPPORT_EMAIL_LINK}>
            {$t('pricing.modal.downgrade.portal_support_link')}
          </Button>
        </div>
      {:else if confirmKind === 'portal'}
        <p>
          {isMoveToFree
            ? $t('pricing.modal.downgrade.portal_note', { current: currentLabel })
            : $t('pricing.modal.downgrade.portal_note_plan', { plan: targetLabel, current: currentLabel })}
        </p>
      {:else}
        <p>{$t('pricing.modal.downgrade.support_note', { plan: targetLabel })}</p>
      {/if}
    </div>

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={onCancel}>
        {$t('pricing.modal.downgrade.cancel', { current: currentLabel })}
      </Button>
      {#if confirmKind === 'portal'}
        <Button size="sm" onclick={onConfirm} testId="plan-downgrade-confirm">
          {$t('pricing.modal.downgrade.confirm_portal')}
        </Button>
      {:else}
        <Button size="sm" href={SUPPORT_EMAIL_LINK} onclick={onConfirm} testId="plan-downgrade-confirm">
          {$t('pricing.modal.downgrade.confirm_support')}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
