<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { onMount } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import { Badge } from '@cio/ui/base/badge';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import Mail from '@lucide/svelte/icons/mail';
  import MailOpen from '@lucide/svelte/icons/mail-open';
  import Clock from '@lucide/svelte/icons/clock';
  import Ban from '@lucide/svelte/icons/ban';
  import CircleCheck from '@lucide/svelte/icons/circle-check';
  import CircleAlert from '@lucide/svelte/icons/circle-alert';
  import UserRoundX from '@lucide/svelte/icons/user-round-x';
  import { AuthUI } from '$features/ui';
  import { currentOrg, mergeAccountOrgFromServer } from '$lib/utils/store/org';
  import { setTheme } from '$lib/utils/functions/theme';
  import { classroomio } from '$lib/utils/services/api';
  import { profile } from '$lib/utils/store/user';
  import { snackbar } from '$features/ui/snackbar/store';
  import { page } from '$app/state';
  import { t } from '$lib/utils/functions/translations';
  import { ROLE } from '@cio/utils/constants';
  import { STUDENT_HOME_ENTRY_PATH } from '@cio/utils/lms';
  import { logout } from '$lib/utils/functions/logout';
  import { ROLE_LABEL_KEYS } from '$features/invite/utils/invite-notification-utils';

  let { data } = $props();

  let loading = $state(false);

  const inviteStatus = $derived(data.invite?.invite?.status ?? 'INVALID');
  const isInviteEmailMismatch = $derived(
    Boolean(
      $profile.email &&
        data.invite?.invite?.email &&
        $profile.email.toLowerCase() !== data.invite.invite.email.toLowerCase()
    )
  );
  const isInviteActive = $derived(inviteStatus === 'ACTIVE');
  const isAlreadyJoined = $derived(inviteStatus === 'ACCEPTED');

  const orgSlug = $derived(data.currentOrg?.siteName ?? data.invite.organization.siteName ?? '');

  function buildInviteAuthParams(pathname: string, email: string): string {
    const parts: string[] = [];
    if (pathname) parts.push(`redirect=${encodeURIComponent(pathname)}`);
    if (email) parts.push(`email=${encodeURIComponent(email)}`);
    return parts.join('&');
  }

  const loginParams = $derived(buildInviteAuthParams(page.url?.pathname || '', data.invite?.invite?.email || ''));

  const orgName = $derived(data.invite?.organization?.name ?? '');
  const inviteRoleId = $derived(data.invite?.invite?.roleId ?? 0);
  const inviteRoleKey = $derived(ROLE_LABEL_KEYS[inviteRoleId]);
  const inviteRoleLabel = $derived(inviteRoleKey ? $t(inviteRoleKey) : (data.invite?.invite?.roleLabel ?? ''));

  function getBlockedInviteMessage(): string {
    if (inviteStatus === 'EXPIRED') {
      return t.get('invite.organization.messages.expired');
    }

    if (inviteStatus === 'REVOKED') {
      return t.get('invite.organization.messages.revoked');
    }

    if (inviteStatus === 'ACCEPTED') {
      return t.get('invite.organization.messages.accepted');
    }

    if (inviteStatus === 'ACTIVE' && isInviteEmailMismatch) {
      return t.get('invite.organization.messages.email_mismatch');
    }

    return t.get('invite.organization.messages.invalid');
  }

  const inviteHeadingKeys: Record<string, string> = {
    ACTIVE: 'invite.organization.heading',
    EXPIRED: 'invite.organization.heading_expired',
    REVOKED: 'invite.organization.heading_revoked',
    ACCEPTED: 'invite.organization.heading_accepted'
  };
  const inviteDescriptionKey = $derived(
    inviteStatus === 'ACCEPTED' ? 'invite.organization.messages.accepted' : 'invite.organization.ask_for_new_invite'
  );
  const inviteHeadingIcons = {
    ACTIVE: { icon: MailOpen, color: 'ui:stroke-primary' },
    EXPIRED: { icon: Clock, color: 'stroke-amber-500' },
    REVOKED: { icon: Ban, color: 'stroke-red-500' },
    ACCEPTED: { icon: CircleCheck, color: 'stroke-green-600' }
  } as const;
  const inviteHeadingIcon = $derived(
    inviteHeadingIcons[inviteStatus as keyof typeof inviteHeadingIcons] ?? {
      icon: CircleAlert,
      color: 'stroke-red-500'
    }
  );
  const InviteHeadingIcon = $derived(inviteHeadingIcon.icon);
  const inviteHeadingKey = $derived(inviteHeadingKeys[inviteStatus] ?? 'invite.organization.heading_invalid');

  const showAccountSwitch = $derived(isInviteEmailMismatch && inviteStatus === 'ACTIVE');

  async function handleLogoutAndContinue() {
    loading = true;

    try {
      await logout(false);
      window.location.href = resolve(`/login?${loginParams}`, {});
    } catch (error) {
      console.error('Failed to switch account', error);
      loading = false;
    }
  }

  async function handleSubmit() {
    if (inviteStatus !== 'ACTIVE') {
      snackbar.error(getBlockedInviteMessage());
      return;
    }

    if (!$profile.id || !$profile.email) {
      const qs = buildInviteAuthParams(page.url?.pathname || '', data.invite?.invite?.email || '');
      return goto(resolve(`/signup?${qs}`, {}));
    }

    if (isInviteEmailMismatch) {
      snackbar.error(getBlockedInviteMessage());
      return;
    }

    loading = true;

    try {
      const response = await classroomio.invite.organization[':token'].accept.$post({
        param: { token: data.token }
      });
      const result = await response.json();

      if (!result.success || !result.data) {
        const failed = result as { error?: string; message?: string };
        snackbar.error(failed.error ?? failed.message ?? t.get('invite.organization.messages.join_failed'));
        return;
      }

      snackbar.success('invite.organization.messages.joined');

      window.location.href = result.data.redirectTo || '/org';
    } catch (error) {
      console.error('Failed to accept organization invite', error);
      snackbar.error('invite.organization.messages.join_failed');
    } finally {
      loading = false;
    }
  }

  function handleStaySignedIn() {
    return goto(resolve('/org', {}));
  }

  function handleNavigateAfterJoined() {
    if (inviteRoleId === ROLE.STUDENT) {
      return goto(resolve(STUDENT_HOME_ENTRY_PATH, {}));
    }
    return goto(resolve(orgSlug ? `/org/${orgSlug}` : '/org', {}));
  }

  onMount(async () => {
    if (!data.currentOrg) return;

    setTheme(data.currentOrg?.theme || '');
    currentOrg.set(mergeAccountOrgFromServer(data.currentOrg));
  });
</script>

<svelte:head>
  <title>{$t('invite.organization.page_title', { orgName: data.invite.organization.name })}</title>
</svelte:head>

{#snippet inviteCard()}
  <div class="ui:border-primary flex w-full items-center gap-2.5 rounded-lg border p-3 text-left">
    <span class="ui:bg-primary flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
      <Mail class="h-4 w-4 stroke-white" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="ui:text-muted-foreground text-xs">{$t('invite.organization.invite_sent_to')}</p>
      <p class="text-[13px] font-semibold break-words dark:text-white">{data.invite.invite.email}</p>
    </div>
    <Badge>{inviteRoleLabel}</Badge>
  </div>
{/snippet}

<AuthUI
  isLogin={false}
  {handleSubmit}
  isLoading={loading}
  showOnlyContent={true}
  showLogo={true}
  logoName={orgName}
  logoUrl={data.invite.organization.avatarUrl}
>
  {#if showAccountSwitch}
    <div class="-mt-3 flex w-full flex-col items-center text-center">
      <p class="text-sm font-light dark:text-white">{orgName}</p>
      <h1 class="mt-3 flex items-center gap-2 text-xl font-semibold dark:text-white">
        <UserRoundX class="ui:stroke-primary h-5 w-5 shrink-0" />
        {$t('invite.organization.mismatch.title')}
      </h1>
      <p class="ui:text-muted-foreground mt-2 text-sm">{$t('invite.organization.mismatch.description')}</p>

      <div class="mt-5 flex w-full items-center gap-3 rounded-lg border p-3 text-left">
        <UserAvatar src={$profile.avatarUrl} alt={$profile.fullname} />
        <div class="min-w-0">
          <p class="ui:text-muted-foreground text-xs">{$t('invite.organization.mismatch.signed_in_as')}</p>
          <p class="truncate text-sm font-semibold dark:text-white">{$profile.email}</p>
        </div>
      </div>

      <ArrowDown class="ui:text-muted-foreground my-2 h-4 w-4" />

      <div class="mt-0 w-full">{@render inviteCard()}</div>

      <div class="mt-5 flex w-full flex-wrap items-center justify-center gap-3">
        <Button type="button" variant="outline" onclick={handleStaySignedIn} disabled={loading}>
          {$t('invite.organization.mismatch.stay_signed_in')}
        </Button>
        <Button type="button" onclick={handleLogoutAndContinue} disabled={loading} {loading}>
          {$t('invite.organization.mismatch.switch_account')}
        </Button>
      </div>

      <p class="ui:text-muted-foreground mt-5 w-full border-t pt-4 text-xs">
        {$t('invite.organization.mismatch.footer')}
        <a class="ui:text-primary hover:underline" href={`mailto:${$profile.email}`}>{$profile.email}</a>
      </p>
    </div>
  {:else}
    <div class="-mt-3 flex w-full flex-col items-center text-center">
      <p class="text-sm font-light dark:text-white">{orgName}</p>
      <h1 class="mt-4 flex items-center gap-2 text-xl font-semibold dark:text-white">
        <InviteHeadingIcon class="{inviteHeadingIcon.color} h-5 w-5 shrink-0" />
        {$t(inviteHeadingKey)}
      </h1>
      <p class="ui:text-muted-foreground mt-2 text-sm">
        {isInviteActive ? $t('invite.organization.description') : $t(inviteDescriptionKey)}
      </p>

      <div class="mt-5 w-full">{@render inviteCard()}</div>

      {#if isAlreadyJoined}
        <div class="mt-5">
          <Button type="button" onclick={handleNavigateAfterJoined}>
            {#if inviteRoleId === ROLE.STUDENT}
              {$t('navigation.goto_lms')}
            {:else}
              {$t('invite.organization.go_to_dashboard')}
            {/if}
          </Button>
        </div>
      {:else if isInviteActive}
        <div class="mt-5">
          <Button type="submit" disabled={loading} {loading}>
            {$t('invite.organization.accept_button')}
          </Button>
        </div>
      {/if}

      <p class="ui:text-muted-foreground mt-5 w-full border-t pt-4 text-sm">
        {$t('login.already_have_account')}
        <a class="ui:text-primary hover:underline" href={resolve(`/login?${loginParams}`, {})}> {$t('login.login')}</a>
      </p>
    </div>
  {/if}
</AuthUI>
