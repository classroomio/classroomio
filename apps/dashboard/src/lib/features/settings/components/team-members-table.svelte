<script lang="ts">
  import * as Table from '@cio/ui/base/table';
  import * as Tabs from '@cio/ui/base/tabs';
  import * as Select from '@cio/ui/base/select';
  import * as Avatar from '@cio/ui/base/avatar';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Search } from '@cio/ui/custom/search';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import { SvelteSet } from 'svelte/reactivity';
  import { onMount } from 'svelte';

  import { ROLE } from '@cio/utils/constants';
  import { ROLE_LABEL } from '$lib/utils/constants/roles';
  import { t } from '$lib/utils/functions/translations';
  import { formatActivityExact, statusBadgeVariant, statusLabelKey } from '$features/audience/utils/audience-utils';
  import { locale } from '$lib/utils/functions/translations';
  import type { OrganizationTeamMembers } from '$features/org/utils/types';
  import type { TeamMemberRoleFilter, TeamMemberStatusTab } from '$features/settings/utils/types';
  import {
    TEAM_MEMBER_STATUS_TABS,
    countTeamMembersByStatus,
    filterTeamMembers,
    getTeamMemberInitials,
    isActiveNow,
    isPendingTeamMember,
    formatRelativeAge,
    sortCurrentUserFirst
  } from '$features/settings/utils/team-members-utils';

  type TeamMember = OrganizationTeamMembers[number];

  interface Props {
    members: OrganizationTeamMembers;
    currentProfileId: string | undefined;
    loading: boolean;
    canManage: boolean;
    disabled: boolean;
    roleSelectVersion: number;
    onRequestRoleChange: (member: TeamMember, nextRole: string) => void;
    onRemoveMembers: (members: TeamMember[]) => void;
  }

  let {
    members,
    currentProfileId,
    loading,
    canManage,
    disabled,
    roleSelectVersion,
    onRequestRoleChange,
    onRemoveMembers
  }: Props = $props();

  let search = $state('');
  let roleFilter = $state<TeamMemberRoleFilter>('all');
  let statusTab = $state<TeamMemberStatusTab>('all');
  const selectedIds = new SvelteSet<number>();
  const CLOCK_TICK_MS = 30 * 1000;
  let now = $state(Date.now());

  onMount(() => {
    const clock = setInterval(() => (now = Date.now()), CLOCK_TICK_MS);

    return () => clearInterval(clock);
  });

  const roleFilterLabels = $derived<Record<TeamMemberRoleFilter, string>>({
    all: $t('settings.teams.members.all_roles'),
    admin: $t(ROLE_LABEL[ROLE.ADMIN]),
    tutor: $t(ROLE_LABEL[ROLE.TUTOR])
  });

  const statusTabLabels = $derived<Record<TeamMemberStatusTab, string>>({
    all: $t('settings.teams.members.tabs.all'),
    active: $t('settings.teams.members.tabs.active'),
    pending: $t('settings.teams.members.tabs.pending')
  });

  const statusCounts = $derived(countTeamMembersByStatus(members));
  const visibleMembers = $derived(
    sortCurrentUserFirst(filterTeamMembers(members, { search, role: roleFilter, tab: statusTab }), currentProfileId)
  );
  const selectableMembers = $derived(visibleMembers.filter((member) => isSelectable(member)));
  const selectedMembers = $derived(visibleMembers.filter((member) => selectedIds.has(member.id)));
  const allVisibleSelected = $derived(
    selectableMembers.length > 0 && selectableMembers.every((member) => selectedIds.has(member.id))
  );
  const someVisibleSelected = $derived(
    !allVisibleSelected && selectableMembers.some((member) => selectedIds.has(member.id))
  );
  const columnCount = 5;

  function isSelf(member: TeamMember) {
    return member.profileId === currentProfileId;
  }

  function isSelectable(member: TeamMember) {
    return canManage && !isSelf(member);
  }

  function roleLabel(roleId: number) {
    return roleId === ROLE.ADMIN ? ROLE_LABEL[ROLE.ADMIN] : ROLE_LABEL[ROLE.TUTOR];
  }

  function statusLabel(member: TeamMember) {
    if (isPendingTeamMember(member)) {
      const sentAge = formatRelativeAge(member.invitedAt, now, $locale);

      return sentAge
        ? $t('settings.teams.members.status.sent', { age: sentAge })
        : $t('course.navItem.people.teams.invite_sent');
    }

    if (isActiveNow(member.lastActiveAt, now)) return $t('settings.teams.members.status.active_now');

    return formatRelativeAge(member.lastActiveAt, now, $locale) ?? $t('settings.teams.members.status.never');
  }

  function statusTitle(member: TeamMember) {
    return formatActivityExact(isPendingTeamMember(member) ? member.invitedAt : member.lastActiveAt);
  }

  function toggleSelectAll() {
    if (allVisibleSelected) {
      selectableMembers.forEach((member) => selectedIds.delete(member.id));
      return;
    }

    selectableMembers.forEach((member) => selectedIds.add(member.id));
  }

  function toggleRow(memberId: number) {
    if (selectedIds.has(memberId)) {
      selectedIds.delete(memberId);
      return;
    }

    selectedIds.add(memberId);
  }

  function removeSelected() {
    onRemoveMembers(selectedMembers);
  }

  function clearSelection() {
    selectedIds.clear();
  }
</script>

<div class="space-y-2">
  <div class="flex flex-col gap-2 md:flex-row md:items-center">
    <Search
      placeholder={$t('settings.teams.members.search_placeholder')}
      bind:value={search}
      onValueChange={clearSelection}
      class="w-full max-w-none md:flex-1"
    />

    <Select.Root type="single" bind:value={roleFilter} onValueChange={clearSelection}>
      <Select.Trigger class="w-full md:w-36" data-testid="team-members-role-filter">
        {roleFilterLabels[roleFilter]}
      </Select.Trigger>
      <Select.Content>
        <Select.Item value="all">{roleFilterLabels.all}</Select.Item>
        <Select.Item value="admin">{roleFilterLabels.admin}</Select.Item>
        <Select.Item value="tutor">{roleFilterLabels.tutor}</Select.Item>
      </Select.Content>
    </Select.Root>

    <Tabs.Root bind:value={statusTab} onValueChange={clearSelection}>
      <Tabs.List class="w-fit">
        {#each TEAM_MEMBER_STATUS_TABS as tab (tab)}
          <Tabs.Trigger value={tab} class="gap-1.5" data-testid={`team-members-tab-${tab}`}>
            {statusTabLabels[tab]}
            <span class="ui:text-muted-foreground tabular-nums">{statusCounts[tab]}</span>
          </Tabs.Trigger>
        {/each}
      </Tabs.List>
    </Tabs.Root>
  </div>

  {#if selectedMembers.length > 0}
    <div class="flex items-center gap-2 rounded-md border px-4 py-2">
      <p class="text-sm font-medium">
        {$t('settings.teams.members.bulk.selected', { count: selectedMembers.length })}
      </p>
      <Button variant="ghost" size="sm" onclick={clearSelection}>
        {$t('settings.teams.members.bulk.clear')}
      </Button>
      <Button
        variant="destructive"
        size="sm"
        class="ml-auto"
        testId="team-members-bulk-remove"
        {disabled}
        onclick={removeSelected}
      >
        {$t('settings.teams.members.bulk.remove')}
      </Button>
    </div>
  {/if}

  <div class="overflow-x-auto rounded-md border">
    <Table.Root>
      <Table.Header>
        <Table.Row>
          <Table.Head class="w-10">
            <Checkbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected}
              disabled={selectableMembers.length === 0}
              onCheckedChange={toggleSelectAll}
              aria-label={$t('settings.teams.members.select_all')}
            />
          </Table.Head>
          <Table.Head>{$t('settings.teams.members.columns.member')}</Table.Head>
          <Table.Head class="w-40">{$t('settings.teams.members.columns.role')}</Table.Head>
          <Table.Head class="w-44">{$t('settings.teams.members.columns.last_activity')}</Table.Head>
          <Table.Head class="w-12 text-right">
            <span class="sr-only">{$t('settings.teams.members.columns.actions')}</span>
          </Table.Head>
        </Table.Row>
      </Table.Header>
      <Table.Body>
        {#if loading && members.length === 0}
          {#each [0, 1, 2] as index (index)}
            <Table.Row>
              <Table.Cell class="w-10"><Skeleton class="h-4 w-4 rounded-sm" /></Table.Cell>
              <Table.Cell>
                <div class="flex items-center gap-3">
                  <Skeleton class="h-8 w-8 rounded-full" />
                  <Skeleton class="h-4 w-48" />
                </div>
              </Table.Cell>
              <Table.Cell><Skeleton class="h-8 w-28" /></Table.Cell>
              <Table.Cell><Skeleton class="h-4 w-20" /></Table.Cell>
              <Table.Cell class="w-12"></Table.Cell>
            </Table.Row>
          {/each}
        {:else if visibleMembers.length === 0}
          <Table.Row>
            <Table.Cell colspan={columnCount} class="ui:text-muted-foreground py-8 text-center text-sm">
              {$t('settings.teams.members.empty')}
            </Table.Cell>
          </Table.Row>
        {:else}
          {#each visibleMembers as member (member.id)}
            <Table.Row data-testid={`team-member-row-${member.id}`}>
              <Table.Cell class="w-10">
                <Checkbox
                  disabled={!isSelectable(member)}
                  checked={selectedIds.has(member.id)}
                  onCheckedChange={() => toggleRow(member.id)}
                  aria-label={$t('settings.teams.members.select_row', { email: member.email })}
                />
              </Table.Cell>
              <Table.Cell>
                <div class="flex min-w-0 items-center gap-3">
                  <Avatar.Root class="size-8">
                    {#if member.avatarUrl}
                      <Avatar.Image src={member.avatarUrl} alt={member.fullname || member.email} />
                    {/if}
                    <Avatar.Fallback class="text-xs font-medium">{getTeamMemberInitials(member)}</Avatar.Fallback>
                  </Avatar.Root>
                  <span class="truncate text-sm" title={member.fullname || undefined}>{member.email}</span>
                  {#if isSelf(member)}
                    <Badge variant="outline" class="shrink-0">{$t('course.navItem.people.teams.you')}</Badge>
                  {/if}
                  {#if isPendingTeamMember(member)}
                    <Badge
                      variant={statusBadgeVariant('pending')}
                      class="shrink-0"
                      data-testid={`team-member-pending-${member.id}`}
                    >
                      {$t(statusLabelKey('pending'))}
                    </Badge>
                  {/if}
                </div>
              </Table.Cell>
              <Table.Cell>
                {#if isSelectable(member)}
                  {#key `${member.id}-${member.roleId}-${roleSelectVersion}`}
                    <Select.Root
                      type="single"
                      value={member.roleId.toString()}
                      {disabled}
                      onValueChange={(nextRole) => {
                        if (!nextRole) return;

                        onRequestRoleChange(member, nextRole);
                      }}
                    >
                      <Select.Trigger
                        size="sm"
                        class="w-32"
                        data-testid={`team-member-role-${member.id}`}
                        aria-label={$t('course.navItem.people.teams.change_role.label', { email: member.email })}
                      >
                        {$t(roleLabel(member.roleId))}
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value={ROLE.ADMIN.toString()}>{$t(ROLE_LABEL[ROLE.ADMIN])}</Select.Item>
                        <Select.Item value={ROLE.TUTOR.toString()}>{$t(ROLE_LABEL[ROLE.TUTOR])}</Select.Item>
                      </Select.Content>
                    </Select.Root>
                  {/key}
                {:else}
                  <span class="text-sm">{$t(roleLabel(member.roleId))}</span>
                {/if}
              </Table.Cell>
              <Table.Cell class="ui:text-muted-foreground text-sm whitespace-nowrap" title={statusTitle(member)}>
                {statusLabel(member)}
              </Table.Cell>
              <Table.Cell class="w-12 text-right">
                {#if isSelectable(member)}
                  <DropdownMenu.Root>
                    <DropdownMenu.Trigger
                      class="ui:hover:bg-muted inline-flex items-center justify-center rounded-md p-1.5"
                      aria-label={$t('settings.teams.members.row_actions', { email: member.email })}
                      data-testid={`team-member-actions-${member.id}`}
                      {disabled}
                    >
                      <EllipsisVerticalIcon class="ui:text-muted-foreground size-4" />
                    </DropdownMenu.Trigger>
                    <DropdownMenu.Content align="end">
                      <DropdownMenu.Item
                        class="ui:text-destructive ui:focus:text-destructive"
                        onclick={() => onRemoveMembers([member])}
                      >
                        {isPendingTeamMember(member)
                          ? $t('settings.teams.members.revoke_invite')
                          : $t('course.navItem.people.teams.remove')}
                      </DropdownMenu.Item>
                    </DropdownMenu.Content>
                  </DropdownMenu.Root>
                {/if}
              </Table.Cell>
            </Table.Row>
          {/each}
        {/if}
      </Table.Body>
    </Table.Root>
  </div>

  {#if statusCounts.pending > 0}
    <p class="ui:text-muted-foreground text-xs">{$t('settings.teams.members.pending_expiry')}</p>
  {/if}
</div>
