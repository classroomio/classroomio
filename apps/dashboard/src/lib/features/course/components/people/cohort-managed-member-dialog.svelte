<script lang="ts">
  import { resolve } from '$app/paths';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { isOrgAdmin } from '$lib/utils/store/org';

  interface Props {
    open: boolean;
    cohortId: string;
    cohortName: string;
    memberName: string;
  }

  let { open = $bindable(), cohortId, cohortName, memberName }: Props = $props();

  const cohortPeopleHref = $derived(resolve('/cohorts/[id]/people', { id: cohortId }));
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-md" data-testid="course-people-cohort-managed">
    <Dialog.Header>
      <Dialog.Title>{$t('course.cohorts.remove.title', { cohort: cohortName })}</Dialog.Title>
      <Dialog.Description>
        {$t('course.cohorts.remove.description', { name: memberName, cohort: cohortName })}
      </Dialog.Description>
    </Dialog.Header>

    {#if !$isOrgAdmin}
      <p class="text-sm">{$t('course.cohorts.remove.ask_admin', { cohort: cohortName })}</p>
    {/if}

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => (open = false)}>
        {$t('course.cohorts.remove.cancel')}
      </Button>
      {#if $isOrgAdmin}
        <Button size="sm" href={cohortPeopleHref} testId="course-people-go-to-cohort">
          {$t('course.cohorts.remove.go_to_cohort', { cohort: cohortName })}
        </Button>
      {/if}
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
