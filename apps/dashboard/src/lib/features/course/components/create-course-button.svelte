<script lang="ts">
  import { Button, type ButtonProps } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgLimits, isOrgAdmin } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { goto } from '$app/navigation';
  import { currentOrgPath } from '$lib/utils/store/org';
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';
  import { isCourseCreationBlocked } from '../utils/course-limit-utils';

  let {
    variant,
    isResponsive = false
  }: ButtonProps & {
    isResponsive?: boolean;
  } = $props();

  function onClick() {
    if (isCourseCreationBlocked($currentOrgLimits.courses)) {
      openLimitReachedPrompt('courses');

      return;
    }

    goto(`${$currentOrgPath}/courses?create=true`);
  }
</script>

{#if isResponsive && isMobileStore.current}
  <Button
    variant="outline"
    size="icon"
    disabled={!$isOrgAdmin}
    onclick={onClick}
    aria-label={$t('courses.heading_button')}
  >
    <PlusIcon size={16} />
  </Button>
{:else}
  <Button {variant} onclick={onClick} disabled={!$isOrgAdmin}>{$t('courses.heading_button')}</Button>
{/if}
