<script lang="ts">
  import * as Dialog from '@cio/ui/base/dialog';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { pathGroupsApi } from '../../api';
  import type { PathEnrollmentRule, PathMemberSourceLabel } from '../../utils/types';

  interface Props {
    pathId: string;
    rule: PathEnrollmentRule;
    groupLabel: PathMemberSourceLabel;
    onRemoved: () => void;
    onClose: () => void;
  }

  let { pathId, rule, groupLabel, onRemoved, onClose }: Props = $props();

  let open = $state(true);
  let isRemoving = $state(false);

  const leavingCount = $derived(rule.exclusiveMemberCount);
  const stayingCount = $derived(Math.max(0, rule.memberCount - rule.exclusiveMemberCount));

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      onClose();
    }
  }

  async function handleRemove() {
    isRemoving = true;
    const removed = await pathGroupsApi.removeRule(pathId, rule.id);
    isRemoving = false;

    if (!removed) return;

    onRemoved();
    handleOpenChange(false);
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.people.groups.remove.title')}</Dialog.Title>
      <Dialog.Description>
        {$t('learningPath.people.groups.remove.description', { name: $t(groupLabel.key, groupLabel.values) })}
      </Dialog.Description>
    </Dialog.Header>

    <div class="space-y-2 text-sm">
      {#if leavingCount > 0}
        <p class="font-medium">{$t('learningPath.people.groups.remove.leaving', { count: leavingCount })}</p>
      {:else}
        <p class="font-medium">{$t('learningPath.people.groups.remove.none_leaving')}</p>
      {/if}
      {#if stayingCount > 0}
        <p class="ui:text-muted-foreground">
          {$t('learningPath.people.groups.remove.staying', { count: stayingCount })}
        </p>
      {/if}
      <p class="ui:text-muted-foreground">{$t('learningPath.people.groups.remove.progress_kept')}</p>
    </div>

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => handleOpenChange(false)}>
        {$t('learningPath.people.remove.cancel')}
      </Button>
      <Button
        size="sm"
        variant="destructive"
        onclick={handleRemove}
        loading={isRemoving}
        disabled={isRemoving}
        testId="path-groups-remove-confirm"
      >
        {$t('learningPath.people.groups.remove.confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
