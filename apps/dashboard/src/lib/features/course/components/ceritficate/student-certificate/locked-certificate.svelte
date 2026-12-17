<script lang="ts">
  import Empty from '@cio/ui/custom/empty/empty.svelte';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import LockIcon from '@lucide/svelte/icons/lock';
  import CheckIcon from '@lucide/svelte/icons/check';
  import { courseApi, certificateRequestApi } from '$features/course/api';

  const courseId = $derived(courseApi.course?.id ?? '');
  const isCurrentCourse = $derived(!!courseId && certificateRequestApi.activeCourseId === courseId);
  const isStatusLoading = $derived(!isCurrentCourse || certificateRequestApi.isStatusLoading);
  const isRequested = $derived(isCurrentCourse && !!certificateRequestApi.requestedAt);

  let statusFetchedFor = '';

  $effect(() => {
    if (!courseId || courseId === statusFetchedFor) return;

    statusFetchedFor = courseId;
    void certificateRequestApi.loadStatus(courseId);
  });

  function handleRequest() {
    if (!courseId || isRequested) return;

    void certificateRequestApi.request(courseId);
  }
</script>

<div class="w-full flex-1">
  <Empty
    title={$t('course.navItem.certificates.locked_certificate')}
    description={isRequested
      ? $t('course.navItem.certificates.requested_description')
      : $t('course.navItem.certificates.request_description')}
    icon={LockIcon}
    variant="page"
  >
    <Button
      testId="certificate-request-button"
      onclick={handleRequest}
      disabled={isStatusLoading || isRequested}
      loading={certificateRequestApi.isRequesting}
      variant={isRequested ? 'outline' : 'default'}
    >
      {#if isRequested}
        <CheckIcon />
        {$t('course.navItem.certificates.requested_button')}
      {:else}
        {$t('course.navItem.certificates.request_button')}
      {/if}
    </Button>
  </Empty>
</div>
