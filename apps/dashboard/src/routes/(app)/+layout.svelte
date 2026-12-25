<script lang="ts">
  import { page } from '$app/state';

  import { UpgradeModal, LimitReachedPrompt, PageLoadProgress, PageRestricted, PageStudentLocked } from '$features/ui';
  import { VerifyEmailModal, WelcomeModal } from '$features/onboarding/components';
  import { EarlyAdopterClaimHandler } from '$features/early-adopter-claim/components';
  import { CommandPalette, KeyboardShortcutListener } from '$features/search';
  import { ReportDialog } from '$features/report';
  import SaveAsTemplateDialog from '$features/course/components/save-as-template-dialog.svelte';
  import { MediaUploadHost } from '$features/media/components';
  import PendingInvitationsHost from '$features/invite/components/pending-invitations-host.svelte';
  import { isPublicRoute } from '$lib/utils/functions/routes/isPublicRoute';
  import { currentOrg, isOrgTeamMember } from '$lib/utils/store/org';
  import { isStudentLockActive } from '$features/org/utils/student-lock-utils';
  import { authClient } from '$lib/utils/services/auth/client';

  interface Props {
    children?: import('svelte').Snippet;
    data: {
      isOrgSite: boolean;
      orgSiteName: string;
      org: import('$features/app/types').AccountOrg | null;
      skipAuth: boolean;
      locals: App.Locals;
    };
  }

  let { children, data }: Props = $props();

  let path = $derived(page.url.pathname);

  const session = authClient.useSession();

  const isStudentLocked = $derived(
    (isStudentLockActive(data.org) || isStudentLockActive($currentOrg)) && $isOrgTeamMember === false
  );

  $effect(() => {
    if ($session.isPending || $session.isRefetching || !!$session.data) {
      return;
    }

    if (data.skipAuth) return;

    if (isPublicRoute(path) && (path !== '/' || data.isOrgSite)) {
      return;
    }

    if (!$session.data && !path.startsWith('/login')) {
      window.location.href = '/login';
    }
  });
</script>

<EarlyAdopterClaimHandler />
<UpgradeModal />
<LimitReachedPrompt />
<VerifyEmailModal />
<WelcomeModal />
<CommandPalette />
<KeyboardShortcutListener />
<ReportDialog />
<SaveAsTemplateDialog />
<MediaUploadHost />
<PendingInvitationsHost />

{#if data.org?.isRestricted || $currentOrg.isRestricted}
  <PageRestricted />
{:else if isStudentLocked}
  <PageStudentLocked />
{:else}
  <PageLoadProgress zIndex={10000} />

  {@render children?.()}
{/if}
