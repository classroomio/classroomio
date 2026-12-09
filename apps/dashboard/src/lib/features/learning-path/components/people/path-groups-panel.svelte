<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Table from '@cio/ui/base/table';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import UsersIcon from '@lucide/svelte/icons/users';
  import { t } from '$lib/utils/functions/translations';
  import { pathGroupsApi } from '../../api';
  import type { PathEnrollmentRule } from '../../utils/types';
  import { formatPathShortDate, getPathRuleSourceLabel } from '../../utils/path-people-utils';
  import AddPathGroupDialog from './add-path-group-dialog.svelte';
  import RemovePathGroupDialog from './remove-path-group-dialog.svelte';

  interface Props {
    pathId: string;
    isOrgAdmin: boolean;
    onChanged: () => void;
    onViewMembers: (ruleId: string) => void;
  }

  let { pathId, isOrgAdmin, onChanged, onViewMembers }: Props = $props();

  let isAddOpen = $state(false);
  let ruleToRemove = $state<PathEnrollmentRule | null>(null);

  const rules = $derived(pathGroupsApi.rules);

  function getGroupName(rule: PathEnrollmentRule): string {
    if (rule.kind === 'ALL_LEARNERS') return $t('learningPath.people.groups.all_learners');

    return rule.cohortName ?? $t('learningPath.people.source.cohort_unnamed');
  }

  function canRemove(rule: PathEnrollmentRule): boolean {
    return rule.kind !== 'ALL_LEARNERS' || isOrgAdmin;
  }
</script>

<section class="space-y-3">
  <div class="flex flex-col items-start justify-between gap-2 md:flex-row md:items-center">
    <div class="space-y-1">
      <h2 class="text-base font-semibold">{$t('learningPath.people.groups.title')}</h2>
      <p class="ui:text-muted-foreground max-w-2xl text-sm">{$t('learningPath.people.groups.description')}</p>
    </div>
    <Button onclick={() => (isAddOpen = true)} testId="path-groups-add">
      {$t('learningPath.people.groups.add_button')}
    </Button>
  </div>

  {#if rules === null}
    <div class="space-y-2">
      {#each [0, 1, 2] as index (index)}
        <Skeleton class="h-12 w-full" />
      {/each}
    </div>
  {:else if rules.length === 0}
    <Empty
      icon={UsersIcon}
      title={$t('learningPath.people.groups.empty_title')}
      description={$t('learningPath.people.groups.empty_description')}
    />
  {:else}
    <div class="overflow-x-auto rounded-md border">
      <Table.Root class="min-w-[640px]">
        <Table.Header>
          <Table.Row>
            <Table.Head>{$t('learningPath.people.groups.table.group')}</Table.Head>
            <Table.Head>{$t('learningPath.people.groups.table.members')}</Table.Head>
            <Table.Head>{$t('learningPath.people.groups.table.added')}</Table.Head>
            <Table.Head class="w-48"></Table.Head>
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each rules as rule (rule.id)}
            <Table.Row>
              <Table.Cell>
                <p class="text-sm font-medium">{getGroupName(rule)}</p>
                <p class="ui:text-muted-foreground text-xs">
                  {rule.kind === 'ALL_LEARNERS'
                    ? $t('learningPath.people.groups.kind.all_learners')
                    : $t('learningPath.people.groups.kind.cohort')}
                </p>
              </Table.Cell>
              <Table.Cell>
                <span class="ui:tabular-nums text-sm">
                  {$t('learningPath.people.groups.member_count', { count: rule.memberCount })}
                </span>
              </Table.Cell>
              <Table.Cell>
                <span class="ui:text-muted-foreground text-sm">{formatPathShortDate(rule.createdAt)}</span>
              </Table.Cell>
              <Table.Cell class="text-right">
                <div class="flex items-center justify-end gap-2">
                  <Button size="sm" variant="ghost" onclick={() => onViewMembers(rule.id)}>
                    {$t('learningPath.people.groups.view_members')}
                  </Button>
                  {#if canRemove(rule)}
                    <Button size="sm" variant="outline" onclick={() => (ruleToRemove = rule)}>
                      {$t('learningPath.people.delete_profile')}
                    </Button>
                  {/if}
                </div>
              </Table.Cell>
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>
    <p class="ui:text-muted-foreground text-xs">{$t('learningPath.people.groups.sync_note')}</p>
  {/if}
</section>

{#if isAddOpen}
  <AddPathGroupDialog {pathId} canAddAllLearners={isOrgAdmin} onAdded={onChanged} onClose={() => (isAddOpen = false)} />
{/if}

{#if ruleToRemove}
  <RemovePathGroupDialog
    {pathId}
    rule={ruleToRemove}
    groupLabel={getPathRuleSourceLabel(ruleToRemove)}
    onRemoved={onChanged}
    onClose={() => (ruleToRemove = null)}
  />
{/if}
