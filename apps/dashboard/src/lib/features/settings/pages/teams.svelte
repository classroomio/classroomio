<script lang="ts">
  import * as Select from '@cio/ui/base/select';
  import { Empty } from '@cio/ui/custom/empty';
  import LockIcon from '@lucide/svelte/icons/lock';
  import CopyIcon from '@lucide/svelte/icons/copy';

  import { profile } from '$lib/utils/store/user';
  import {
    getAppOrigin,
    canInviteTeamMembers,
    isTeamMemberLimitReached,
    currentOrg,
    currentOrgLimits,
    isOrgAdmin
  } from '$lib/utils/store/org';
  import { orgApi } from '$features/org/api/org.svelte';
  import { getRemainingTeamSeats, getTeamSeatUsage, hasFreeTeamSeat } from '$features/settings/utils/team-seats-utils';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import type { OrganizationTeamMembers, TeamInviteConfirmation } from '$features/org/utils/types';
  import { ROLE } from '@cio/utils/constants';
  import { ROLE_LABEL } from '$lib/utils/constants/roles';
  import { validateEmailInString } from '$lib/utils/functions/validator';

  import { Input } from '@cio/ui/base/input';
  import { Button } from '@cio/ui/base/button';
  import { UpgradeBanner } from '$features/ui';
  import TeamMembersTable from '$features/settings/components/team-members-table.svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';

  let emailsStr = $state('');
  let errorMessage = $state('');
  let role = $state(ROLE.TUTOR.toString());
  let isRemoving = $state(false);
  let pendingRemoval = $state<OrganizationTeamMembers>([]);
  let isSendingInvite = $state(false);
  let pendingInvite = $state<TeamInviteConfirmation | null>(null);
  let isUpdatingRole = $state(false);
  let roleSelectVersion = $state(0);
  let pendingRoleChange = $state<{
    memberId: number;
    email: string;
    currentRoleId: number;
    nextRoleId: number;
  } | null>(null);

  const canManageTeam = $derived($canInviteTeamMembers);
  const teamSeatUsage = $derived(getTeamSeatUsage($currentOrgLimits.teamMembers));
  const hasSeatAvailable = $derived(teamSeatUsage ? hasFreeTeamSeat(teamSeatUsage) : !$isTeamMemberLimitReached);
  const canAddTeamMembers = $derived($canInviteTeamMembers && hasSeatAvailable);
  const remainingSeats = $derived(teamSeatUsage ? getRemainingTeamSeats(teamSeatUsage) : null);
  const seatsLeftLabel = $derived(
    remainingSeats === null ? '' : $t('settings.teams.seats_left', { count: remainingSeats })
  );
  const seatsUsedLabel = $derived(
    teamSeatUsage && teamSeatUsage.limit !== null
      ? $t('settings.teams.seats', { used: teamSeatUsage.used, limit: teamSeatUsage.limit })
      : ''
  );

  function buildLinkInviteUrl(token: string): string {
    return `${getAppOrigin()}/invite/link/${encodeURIComponent(token)}`;
  }

  async function onCopyInviteLink() {
    if (!canAddTeamMembers) {
      openLimitReachedPrompt('teamMembers');
      return;
    }

    const selectedRoleId = parseInt(role);
    await orgApi.generateLinkInvite(selectedRoleId);

    if (!orgApi.success || orgApi.linkInvite?.roleId !== selectedRoleId) return;

    const linkInviteToken = orgApi.linkInvite?.token;

    if (!linkInviteToken) return;

    await navigator.clipboard.writeText(buildLinkInviteUrl(linkInviteToken));
  }

  async function onSendInvite() {
    // Prevent free plan users from bypassing UI restrictions
    if (!canAddTeamMembers) {
      openLimitReachedPrompt('teamMembers');
      return;
    }

    const { hasError, error: _error, emails } = validateEmailInString(emailsStr);

    if (hasError) {
      errorMessage = _error;
      return;
    }

    await sendTeamInvites(emails, parseInt(role));
  }

  async function sendTeamInvites(emails: string[], selectedRoleId: number, confirmedStudentEmails: string[] = []) {
    if (isSendingInvite || !$isOrgAdmin) return;

    if (!canAddTeamMembers) {
      openLimitReachedPrompt('teamMembers');
      return;
    }

    const organizationId = $currentOrg.id;
    errorMessage = '';
    isSendingInvite = true;
    const response = await orgApi.inviteTeamMembers(emails, selectedRoleId, confirmedStudentEmails);
    isSendingInvite = false;

    if (organizationId !== $currentOrg.id) return;

    if (!response) {
      pendingInvite = null;
      errorMessage = orgApi.errors.emails || orgApi.errors.general || t.get('snackbar.team_members.invite_fail');
      return;
    }

    const result = response.data;
    if (result.existingTeamMembers.length > 0) {
      const members = result.existingTeamMembers
        .map((member) => `${member.email} (${t.get(roleLabel(member.roleId))})`)
        .join(', ');
      errorMessage = t.get('settings.teams.invite.existing', { members });
      pendingInvite = null;
      return;
    }

    if (result.requiresConfirmation) {
      pendingInvite = { organizationId, emails, roleId: selectedRoleId, studentEmails: result.studentEmails };
      return;
    }

    pendingInvite = null;
    emailsStr = result.failedEmails.join(', ');

    if (result.queuedCount > 0) {
      snackbar.success('snackbar.team_members.invite_sent');
    }

    if (result.failedEmails.length > 0) {
      errorMessage = `${t.get('snackbar.team_members.invite_fail')}: ${emailsStr}`;
    }
  }

  function handleInviteDialogOpenChange(isOpen: boolean) {
    if (isOpen || isSendingInvite) return;

    pendingInvite = null;
  }

  async function confirmStudentInvites() {
    const invite = pendingInvite;
    if (!invite || invite.organizationId !== $currentOrg.id) return;

    await sendTeamInvites(invite.emails, invite.roleId, invite.studentEmails);
  }

  function requestRemoval(members: OrganizationTeamMembers) {
    if (!canManageTeam) {
      openLimitReachedPrompt('teamMembers');
      return;
    }

    pendingRemoval = members;
  }

  function handleRemovalDialogOpenChange(isOpen: boolean) {
    if (isOpen || isRemoving) return;

    pendingRemoval = [];
  }

  async function confirmRemoval() {
    if (isRemoving || pendingRemoval.length === 0) return;

    isRemoving = true;
    const removedIds: number[] = [];

    for (const member of pendingRemoval) {
      const removed = await orgApi.removeTeamMember(member.id, { refresh: false });

      if (removed) removedIds.push(member.id);
    }

    const reloaded = await orgApi.getOrgTeam();
    if (!reloaded) {
      orgApi.teamMembers = orgApi.teamMembers.filter((member) => !removedIds.includes(member.id));
    }

    isRemoving = false;
    pendingRemoval = [];

    if (removedIds.length > 0) {
      snackbar.success('snackbar.team_members.remove_success');
    }
  }

  function roleLabel(roleId: number) {
    if (roleId === ROLE.ADMIN || roleId === ROLE.TUTOR || roleId === ROLE.STUDENT) {
      return ROLE_LABEL[roleId];
    }

    return ROLE_LABEL[ROLE.TUTOR];
  }

  function requestRoleChange(member: { id: number; email: string; roleId: number }, nextRole: string) {
    if (!canManageTeam) {
      openLimitReachedPrompt('teamMembers');
      return;
    }

    const nextRoleId = Number(nextRole);
    if (!Number.isInteger(nextRoleId) || nextRoleId === member.roleId) return;

    pendingRoleChange = {
      memberId: member.id,
      email: member.email,
      currentRoleId: member.roleId,
      nextRoleId
    };
  }

  function cancelRoleChange() {
    if (isUpdatingRole) return;

    pendingRoleChange = null;
    roleSelectVersion += 1;
  }

  async function approveRoleChange() {
    if (!pendingRoleChange || isUpdatingRole) return;

    if (!canManageTeam) {
      openLimitReachedPrompt('teamMembers');
      pendingRoleChange = null;
      roleSelectVersion += 1;
      return;
    }

    const memberId = pendingRoleChange.memberId;
    const roleId = pendingRoleChange.nextRoleId;
    if (roleId !== ROLE.ADMIN && roleId !== ROLE.TUTOR) return;

    isUpdatingRole = true;
    await orgApi.updateTeamMemberRole(memberId, roleId);
    isUpdatingRole = false;

    if (orgApi.success) {
      pendingRoleChange = null;
    }
  }

  function handleRoleDialogOpenChange(isOpen: boolean) {
    if (isOpen) return;

    cancelRoleChange();
  }

  const isTeamMemberAdmin = (members: OrganizationTeamMembers, profileId: string | undefined) => {
    return members.some((member) => member.profileId === profileId && member.isAdmin);
  };

  const pendingInviteEmails = $derived(pendingInvite?.studentEmails.join(', ') ?? '');
  const pendingInviteCount = $derived(pendingInvite?.studentEmails.length ?? 0);
  const pendingRemovalCount = $derived(pendingRemoval.length);
  const pendingRemovalEmail = $derived(pendingRemoval[0]?.email ?? '');
  const pendingInviteRoleLabel = $derived($t(roleLabel(pendingInvite?.roleId ?? ROLE.TUTOR)));

  let listedOrgId = '';

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!$isOrgAdmin) {
      listedOrgId = '';
      return;
    }

    if (!organizationId || organizationId === listedOrgId) return;

    listedOrgId = organizationId;
    void orgApi.getOrgTeam();
  });
</script>

{#snippet seatCount(label: string, testId: string)}
  {#if label}
    <span
      class={['text-sm font-normal', hasSeatAvailable ? 'ui:text-muted-foreground' : 'text-red-500']}
      data-testid={testId}
    >
      {label}
    </span>
  {/if}
{/snippet}

{#if $isOrgAdmin === false}
  <Empty
    title={$t('settings.teams.permission.title')}
    description={$t('settings.teams.permission.description')}
    icon={LockIcon}
    variant="page"
  />
{:else if $isOrgAdmin}
  <UpgradeBanner>{$t('upgrade.team')}</UpgradeBanner>

  <Field.Group class="w-full max-w-3xl! px-2">
    <Field.Set>
      <Field.Legend class="flex items-baseline gap-2">
        {$t('course.navItem.people.teams.add')}
        {@render seatCount(seatsLeftLabel, 'team-seats-left')}
      </Field.Legend>
      <Field.Description class="mb-5">{$t('course.navItem.people.teams.add_team')}</Field.Description>

      <div class="flex flex-col gap-4 lg:grid lg:grid-cols-[minmax(0,1fr)_16rem_auto] lg:items-start">
        <Field.Field class="min-w-0">
          <Input
            placeholder={$t('course.navItem.people.teams.placeholder')}
            bind:value={emailsStr}
            class="w-full"
            disabled={!canAddTeamMembers || isSendingInvite}
            oninput={() => {
              errorMessage = '';
              orgApi.clearError('emails');
            }}
          />
          {#if errorMessage}
            <Field.Error>{errorMessage}</Field.Error>
          {/if}
        </Field.Field>

        <div class="w-full lg:w-64">
          <Select.Root type="single" bind:value={role} disabled={!canAddTeamMembers || isSendingInvite}>
            <Select.Trigger id="invite-role" class="w-full max-w-none">
              <p>{role ? $t(ROLE_LABEL[role]) : $t('course.navItem.people.teams.link_invite.select_role')}</p>
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={ROLE.ADMIN.toString()}>{$t(ROLE_LABEL[ROLE.ADMIN])}</Select.Item>
              <Select.Item value={ROLE.TUTOR.toString()}>{$t(ROLE_LABEL[ROLE.TUTOR])}</Select.Item>
            </Select.Content>
          </Select.Root>

          <Button
            variant="link"
            size="sm"
            class="h-auto justify-start"
            onclick={onCopyInviteLink}
            loading={orgApi.isLoading}
            disabled={orgApi.isLoading || !canAddTeamMembers}
          >
            <CopyIcon size={14} />
            {$t('course.navItem.people.teams.link_invite.copy_invite_link')}
          </Button>
        </div>

        <div class="lg:self-start">
          <Button
            variant="default"
            onclick={onSendInvite}
            loading={isSendingInvite}
            disabled={orgApi.isLoading || !canAddTeamMembers}
          >
            {$t('course.navItem.people.teams.send_invite')}
          </Button>
        </div>
      </div>
    </Field.Set>

    <Field.Separator />

    <Field.Set>
      <Field.Legend class="flex items-baseline gap-2">
        {$t('course.navItem.people.teams.members')}
        {@render seatCount(seatsUsedLabel, 'team-seats-count')}
      </Field.Legend>
      <TeamMembersTable
        members={orgApi.teamMembers}
        currentProfileId={$profile.id}
        loading={orgApi.isLoading}
        canManage={isTeamMemberAdmin(orgApi.teamMembers, $profile.id)}
        disabled={!canManageTeam || isUpdatingRole || isRemoving || pendingRoleChange !== null}
        {roleSelectVersion}
        onRequestRoleChange={requestRoleChange}
        onRemoveMembers={requestRemoval}
      />
    </Field.Set>
  </Field.Group>

  <Dialog.Root open={pendingInvite !== null} onOpenChange={handleInviteDialogOpenChange}>
    <Dialog.Content class="w-full max-w-md">
      <Dialog.Header>
        <Dialog.Title>
          {$t('settings.teams.invite.confirm_title', { count: pendingInviteCount })}
        </Dialog.Title>
        <Dialog.Description class="max-h-[55vh] overflow-y-auto break-words">
          {#if pendingInvite}
            {$t('settings.teams.invite.confirm_description', {
              count: pendingInviteCount,
              emails: pendingInviteEmails,
              role: pendingInviteRoleLabel
            })}
          {/if}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button
          variant="outline"
          size="sm"
          onclick={() => handleInviteDialogOpenChange(false)}
          disabled={isSendingInvite}
        >
          {$t('common.cancel')}
        </Button>
        <Button
          size="sm"
          testId="confirm-student-team-invite"
          onclick={confirmStudentInvites}
          loading={isSendingInvite}
          disabled={isSendingInvite}
        >
          {$t('course.navItem.people.teams.send_invite')}
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>

  <Dialog.Root open={pendingRoleChange !== null} onOpenChange={handleRoleDialogOpenChange}>
    <Dialog.Content class="w-full max-w-md">
      <Dialog.Header>
        <Dialog.Title>{$t('course.navItem.people.teams.change_role.title')}</Dialog.Title>
        <Dialog.Description>
          {#if pendingRoleChange}
            {$t('course.navItem.people.teams.change_role.description', {
              email: pendingRoleChange.email,
              currentRole: $t(roleLabel(pendingRoleChange.currentRoleId)),
              nextRole: $t(roleLabel(pendingRoleChange.nextRoleId))
            })}
          {/if}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button
          variant="outline"
          size="sm"
          testId="team-member-role-cancel"
          onclick={cancelRoleChange}
          disabled={isUpdatingRole}
        >
          {$t('course.navItem.people.teams.change_role.cancel')}
        </Button>
        <Button
          size="sm"
          testId="team-member-role-approve"
          onclick={approveRoleChange}
          loading={isUpdatingRole}
          disabled={isUpdatingRole || !pendingRoleChange}
        >
          {$t('course.navItem.people.teams.change_role.approve')}
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>

  <Dialog.Root open={pendingRemovalCount > 0} onOpenChange={handleRemovalDialogOpenChange}>
    <Dialog.Content class="w-full max-w-md">
      <Dialog.Header>
        <Dialog.Title>
          {$t('settings.teams.members.remove_confirm.title', { count: pendingRemovalCount })}
        </Dialog.Title>
        <Dialog.Description class="break-words">
          {$t('settings.teams.members.remove_confirm.description', {
            count: pendingRemovalCount,
            email: pendingRemovalEmail
          })}
        </Dialog.Description>
      </Dialog.Header>
      <Dialog.Footer>
        <Button variant="outline" size="sm" onclick={() => handleRemovalDialogOpenChange(false)} disabled={isRemoving}>
          {$t('common.cancel')}
        </Button>
        <Button
          variant="destructive"
          size="sm"
          testId="team-members-remove-confirm"
          onclick={confirmRemoval}
          loading={isRemoving}
          disabled={isRemoving}
        >
          {$t('settings.teams.members.remove_confirm.confirm')}
        </Button>
      </Dialog.Footer>
    </Dialog.Content>
  </Dialog.Root>
{/if}
