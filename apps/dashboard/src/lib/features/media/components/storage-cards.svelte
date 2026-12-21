<script lang="ts">
  import FileIcon from '@lucide/svelte/icons/file';
  import FileVideoIcon from '@lucide/svelte/icons/file-video';
  import Link2Icon from '@lucide/svelte/icons/link-2';
  import PackageIcon from '@lucide/svelte/icons/package';
  import { resolve } from '$app/paths';
  import { Progress } from '@cio/ui/base/progress';
  import { Button } from '@cio/ui/base/button';
  import { EXTRA_STORAGE_ADDON, formatStorageBytes, isResourceLimitReached, usagePercent } from '@cio/utils/plans';

  import { ActivityCard } from '$features/ui';
  import { canPurchaseExtraStorage, startAddonCheckout } from '$features/settings/utils/billing-portal-utils';
  import {
    currentOrg,
    currentOrgLimits,
    currentOrgPath,
    currentOrgPlan,
    isOrgAdmin,
    isSecondaryOrganization
  } from '$lib/utils/store/org';
  import { formatBytes, formatBytesSecondary } from '$features/media/utils';
  import type { AssetStorageSummary } from '$features/media/utils';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    storageSummary: AssetStorageSummary | null;
  }

  let { storageSummary }: Props = $props();

  function bytesDescription(bytes: number | null | undefined, fallbackKey: string): string {
    return formatBytesSecondary(bytes) ?? t.get(fallbackKey);
  }

  const storageUsage = $derived($currentOrgLimits.storageBytes);
  const storageUsedLabel = $derived(formatStorageBytes(storageUsage?.used ?? 0));
  const storageLimitLabel = $derived(storageUsage?.limit == null ? null : formatStorageBytes(storageUsage.limit));
  const storagePercent = $derived(usagePercent(storageUsage?.used ?? 0, storageUsage?.limit));
  const isStorageFull = $derived(isResourceLimitReached(storageUsage) && storageUsage?.limit !== 0);

  const canBuyStorage = $derived(
    canPurchaseExtraStorage({
      isAdmin: $isOrgAdmin === true,
      isSecondaryOrganization: $isSecondaryOrganization,
      planName: $currentOrgPlan?.planName
    })
  );
  const extraStorageAmount = formatStorageBytes(EXTRA_STORAGE_ADDON.AMOUNT);

  const scormBytes = $derived(storageSummary?.bytesByKind?.['scorm'] ?? 0);

  const storageCards = $derived([
    {
      icon: FileIcon,
      title: t.get('media_manager.storage.total_bytes'),
      percentage: formatBytes(storageSummary?.totalBytes ?? 0),
      description: bytesDescription(storageSummary?.totalBytes, 'media_manager.storage.total_bytes'),
      hidePercentage: true
    },
    {
      icon: FileVideoIcon,
      title: t.get('media_manager.storage.internal_bytes'),
      percentage: formatBytes(storageSummary?.internalBytes ?? 0),
      description: bytesDescription(storageSummary?.internalBytes, 'media_manager.storage.internal_bytes'),
      hidePercentage: true
    },
    {
      icon: Link2Icon,
      title: t.get('media_manager.storage.external_assets'),
      percentage: storageSummary?.externalAssetCount ?? 0,
      description: t.get('media_manager.storage.external_assets'),
      hidePercentage: true
    },
    ...(scormBytes > 0
      ? [
          {
            icon: PackageIcon,
            title: t.get('media_manager.storage.scorm_bytes'),
            percentage: formatBytes(scormBytes),
            description: bytesDescription(scormBytes, 'media_manager.storage.scorm_bytes'),
            hidePercentage: true
          }
        ]
      : [])
  ]);
</script>

{#if storageUsage}
  <div class="mb-4 flex w-full flex-col gap-2 rounded-xl border p-4 md:px-5" data-testid="media-storage-limit">
    <div class="flex flex-wrap items-baseline justify-between gap-2">
      <p class="text-sm font-medium text-gray-600 dark:text-gray-200">{$t('media_manager.storage.limit_title')}</p>
      <div class="flex flex-wrap items-center gap-3">
        {#if storageUsage.limit !== 0}
          <p
            class="text-sm tabular-nums {isStorageFull ? 'ui:text-destructive font-medium' : ''}"
            data-testid="media-storage-used"
          >
            {#if storageLimitLabel === null}
              {$t('media_manager.storage.limit_unlimited', { used: storageUsedLabel })}
            {:else}
              {$t('media_manager.storage.limit_used', { used: storageUsedLabel, limit: storageLimitLabel })}
            {/if}
          </p>
        {/if}
        {#if canBuyStorage}
          <Button
            size="sm"
            variant="outline"
            testId="media-add-storage"
            onclick={() => startAddonCheckout('extra-storage', $currentOrg.id)}
          >
            {$t('media_manager.storage.add_storage', {
              amount: extraStorageAmount,
              price: EXTRA_STORAGE_ADDON.MONTHLY_PRICE_USD
            })}
          </Button>
        {/if}
      </div>
    </div>
    {#if storageLimitLabel !== null && storageUsage.limit !== 0}
      <Progress
        value={storagePercent}
        variant={isStorageFull ? 'destructive' : 'default'}
        aria-label={$t('media_manager.storage.limit_title')}
      />
    {/if}
    <p
      class="text-xs md:text-sm {isStorageFull ? 'ui:text-destructive' : 'text-gray-500 dark:text-gray-300'}"
      data-testid="media-storage-hint"
    >
      {#if isStorageFull}
        {$t('media_manager.storage.limit_full_hint')}
      {:else if storageLimitLabel === null}
        {$t('media_manager.storage.limit_unlimited_hint')}
      {:else if storageUsage.limit === 0}
        {$t('media_manager.storage.limit_not_included')}
      {:else}
        {$t('media_manager.storage.limit_hint', { limit: storageLimitLabel })}
      {/if}
      {#if $isOrgAdmin && storageLimitLabel !== null}
        <a class="ui:text-primary ml-1 underline" href={resolve(`${$currentOrgPath}/settings/billing`, {})}>
          {$t('media_manager.storage.limit_see_plans')}
        </a>
      {/if}
    </p>
  </div>
{/if}

{#if storageSummary}
  <div class="flex w-full flex-wrap items-center justify-between gap-4">
    {#each storageCards as card}
      <ActivityCard activity={card} className="max-w-[300px]" />
    {/each}
  </div>
{/if}
