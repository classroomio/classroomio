<script lang="ts">
  import { Button, type ButtonProps } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { canUseLearningPaths, isOrgAdmin } from '$lib/utils/store/org';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import ZapIcon from '@lucide/svelte/icons/zap';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { goto } from '$app/navigation';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';

  let {
    variant,
    isResponsive = false,
    onclick
  }: ButtonProps & {
    isResponsive?: boolean;
    onclick?: () => void;
  } = $props();

  function handleClick() {
    if (!$canUseLearningPaths) {
      openUpgradeModal();
      return;
    }

    if (onclick) {
      onclick();
      return;
    }

    goto(`${$currentOrgPath}/paths?create=true`);
  }
</script>

{#if isResponsive && isMobileStore.current}
  <Button
    variant="outline"
    size="icon"
    aria-label={$t('learningPath.listing.create_path')}
    disabled={!$isOrgAdmin}
    onclick={handleClick}
    testId="path-listing-create"
  >
    {#if $canUseLearningPaths}
      <PlusIcon size={16} />
    {:else}
      <ZapIcon size={16} />
    {/if}
  </Button>
{:else}
  <Button {variant} onclick={handleClick} disabled={!$isOrgAdmin} testId="path-listing-create">
    {#if !$canUseLearningPaths}
      <ZapIcon class="size-4" />
    {/if}
    {$t('learningPath.listing.create_path')}
  </Button>
{/if}
