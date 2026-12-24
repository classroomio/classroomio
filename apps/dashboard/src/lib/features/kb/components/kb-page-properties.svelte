<script lang="ts">
  import BadgeCheckIcon from '@lucide/svelte/icons/badge-check';
  import CheckIcon from '@lucide/svelte/icons/check';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import LockIcon from '@lucide/svelte/icons/lock';
  import UsersIcon from '@lucide/svelte/icons/users';
  import type { Snippet } from 'svelte';
  import dayjs from 'dayjs';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Popover from '@cio/ui/base/popover';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import { cn } from '@cio/ui/tools';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { orgApi } from '$features/org/api/org.svelte';
  import { kbApi } from '../api';
  import { kbPageAudienceChip, kbVerificationState } from '../utils/kb-space-utils';
  import type { KbPageDetail, KbPageVerificationDuration } from '../utils/types';

  type KbPageProperties = Pick<
    KbPageDetail,
    'id' | 'ownerId' | 'ownerFullname' | 'ownerAvatarUrl' | 'status' | 'spaceVisibility' | 'verifiedUntil'
  >;

  interface Props {
    kbPage: KbPageProperties;
    canEdit?: boolean;
    /** Chips another feature adds after the built-in ones, such as "Synced from …" or "Used in N lessons". */
    extra?: Snippet;
    onChange?: (kbPage: KbPageDetail) => void;
  }

  let { kbPage, canEdit = false, extra, onChange }: Props = $props();

  let ownerOpen = $state(false);
  let isSaving = $state(false);

  const VERIFY_OPTIONS: Array<{ duration: KbPageVerificationDuration; labelKey: string }> = [
    { duration: '30d', labelKey: 'kb.properties.verify_30d' },
    { duration: '90d', labelKey: 'kb.properties.verify_90d' },
    { duration: '180d', labelKey: 'kb.properties.verify_180d' }
  ];

  const verification = $derived(kbVerificationState(kbPage.verifiedUntil));
  const audience = $derived(kbPageAudienceChip(kbPage.status, kbPage.spaceVisibility));
  const ownerFirstName = $derived((kbPage.ownerFullname ?? '').split(' ')[0] || $t('kb.properties.owner_fallback'));
  const owners = $derived(orgApi.teamMembers.filter((member) => member.profileId));

  const chipClass = 'inline-flex h-[26px] items-center gap-1.5 rounded-md px-1.5 whitespace-nowrap';
  const buttonChipClass = `${chipClass} ui:hover:bg-muted ui:hover:text-foreground disabled:pointer-events-none`;

  function applyResult(updated: KbPageDetail | null, errorKey: string) {
    isSaving = false;

    if (!updated) {
      snackbar.error(errorKey);
      return;
    }

    onChange?.(updated);
  }

  async function handleOwnerPick(profileId: string) {
    ownerOpen = false;
    if (profileId === kbPage.ownerId) return;

    isSaving = true;
    const updated = await kbApi.updateKbPageOwner(kbPage.id, profileId);
    applyResult(updated as KbPageDetail | null, 'kb.properties.owner_error');
  }

  async function handleVerify(duration: KbPageVerificationDuration) {
    isSaving = true;
    const updated = await kbApi.verifyKbPage(kbPage.id, duration);
    applyResult(updated as KbPageDetail | null, 'kb.properties.verify_error');
  }

  async function handleRemoveVerification() {
    isSaving = true;
    const updated = await kbApi.removeKbPageVerification(kbPage.id);
    applyResult(updated as KbPageDetail | null, 'kb.properties.verify_error');
  }

  $effect(() => {
    if (canEdit && orgApi.teamMembers.length === 0) {
      void orgApi.getOrgTeam();
    }
  });
</script>

<div class="ui:text-muted-foreground -mx-1.5 flex flex-wrap items-center gap-0.5 text-[13px]">
  {#if canEdit}
    <Popover.Root bind:open={ownerOpen}>
      <Popover.Trigger class={buttonChipClass} disabled={isSaving}>
        <UserAvatar src={kbPage.ownerAvatarUrl} alt={kbPage.ownerFullname ?? ''} class="size-[18px]" />
        {kbPage.ownerFullname}
      </Popover.Trigger>
      <Popover.Content align="start" class="w-64 p-1 text-[13px]">
        <p class="ui:text-muted-foreground px-2 pt-1.5 pb-1 text-[11px] font-medium">{$t('kb.properties.owner')}</p>
        <div class="max-h-64 overflow-y-auto">
          {#each owners as member (member.profileId)}
            <button
              type="button"
              class="ui:hover:bg-muted flex min-h-[30px] w-full items-center gap-2.5 rounded-[5px] px-2 py-1 text-left"
              onclick={() => handleOwnerPick(member.profileId!)}
            >
              <UserAvatar src={member.avatarUrl} alt={member.fullname ?? member.email ?? ''} class="size-5" />
              <span class="min-w-0 flex-1 truncate">{member.fullname || member.email}</span>
              {#if member.profileId === kbPage.ownerId}
                <CheckIcon size={14} class="ui:text-muted-foreground" />
              {/if}
            </button>
          {/each}
        </div>
        <p class="ui:text-muted-foreground border-t px-2 pt-2 pb-1.5 text-xs">{$t('kb.properties.owner_note')}</p>
      </Popover.Content>
    </Popover.Root>
  {:else}
    <span class={chipClass}>
      <UserAvatar src={kbPage.ownerAvatarUrl} alt={kbPage.ownerFullname ?? ''} class="size-[18px]" />
      {kbPage.ownerFullname}
    </span>
  {/if}

  {#snippet verificationLabel()}
    <BadgeCheckIcon size={14} class="custom" />
    {#if verification.state === 'verified'}
      {$t('kb.properties.verified_until', { date: dayjs(verification.until).format('D MMM YYYY') })}
    {:else if verification.state === 'expired'}
      {$t('kb.properties.verification_expired', { time: calDateDiff(verification.since) })}
    {:else}
      {$t('kb.properties.verify')}
    {/if}
  {/snippet}

  {#if canEdit}
    <DropdownMenu.Root>
      <DropdownMenu.Trigger
        class={cn(buttonChipClass, verification.state === 'expired' && 'text-amber-600 dark:text-amber-500')}
        disabled={isSaving}
      >
        {@render verificationLabel()}
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="start" class="w-64 text-[13px]">
        <DropdownMenu.Label class="ui:text-muted-foreground text-[11px] font-medium">
          {$t('kb.properties.verify_for')}
        </DropdownMenu.Label>
        {#each VERIFY_OPTIONS as option (option.duration)}
          <DropdownMenu.Item onclick={() => handleVerify(option.duration)}>{$t(option.labelKey)}</DropdownMenu.Item>
        {/each}
        {#if verification.state !== 'none'}
          <DropdownMenu.Separator />
          <DropdownMenu.Item onclick={handleRemoveVerification}>{$t('kb.properties.verify_remove')}</DropdownMenu.Item>
        {/if}
        <p class="ui:text-muted-foreground border-t px-2 pt-2 pb-1.5 text-xs">
          {$t('kb.properties.verify_note', { name: ownerFirstName })}
        </p>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  {:else if verification.state !== 'none'}
    <span class={cn(chipClass, verification.state === 'expired' && 'text-amber-600 dark:text-amber-500')}>
      {@render verificationLabel()}
    </span>
  {/if}

  {#if audience === 'draft'}
    <span class={chipClass}>
      <span class="ui:border-muted-foreground size-1.5 rounded-full border-[1.5px]"></span>
      {$t('kb.properties.draft')}
    </span>
  {:else if audience === 'site'}
    <span class={chipClass}><GlobeIcon size={14} />{$t('kb.properties.on_help_site')}</span>
  {:else if audience === 'members'}
    <span class={chipClass}><UsersIcon size={14} />{$t('kb.properties.members_can_read')}</span>
  {:else}
    <span class={chipClass}><LockIcon size={14} />{$t('kb.properties.team_only')}</span>
  {/if}

  {@render extra?.()}
</div>
