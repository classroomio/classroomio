<script lang="ts">
  import { resolve } from '$app/paths';
  import { MyLearningPage } from '$features/learning-path/pages';
  import { toLmsAvailabilityContext } from '$features/ui/navigation/lms-navigation';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { Button } from '@cio/ui/base/button';
  import * as Page from '@cio/ui/base/page';
  import { getLmsDestinationByKey, isLmsDestinationAvailable } from '@cio/utils/lms';

  const certificatesDestination = getLmsDestinationByKey('certificates');
  const canViewCertificates = $derived(
    !!$currentOrg.id &&
      !!certificatesDestination &&
      isLmsDestinationAvailable(certificatesDestination, toLmsAvailabilityContext($currentOrg))
  );
</script>

<svelte:head>
  <title>My Learning</title>
</svelte:head>

<Page.Root class="w-full">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('learningPath.my_learning.heading')}</Page.Title>
      <Page.Subtitle>{$t('learningPath.my_learning.subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
    {#if canViewCertificates}
      <Page.Action>
        <Button variant="secondary" href={resolve('/lms/certificates', {})} testId="my-learning-view-completed-courses">
          {$t('learningPath.my_learning.view_completed_courses')}
        </Button>
      </Page.Action>
    {/if}
  </Page.Header>
  <Page.Body>
    {#snippet child()}
      <MyLearningPage />
    {/snippet}
  </Page.Body>
</Page.Root>
