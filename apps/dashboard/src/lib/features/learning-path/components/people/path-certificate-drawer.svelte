<script lang="ts">
  import * as Sheet from '@cio/ui/base/sheet';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Label } from '@cio/ui/base/label';
  import { Textarea } from '@cio/ui/base/textarea';
  import { Certificate } from '@cio/ui';
  import { CloseIcon, HoverableItem } from '@cio/ui/custom/moving-icons';
  import CheckIcon from '@lucide/svelte/icons/check';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import InfoIcon from '@lucide/svelte/icons/info';
  import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
  import { resolveCertificateDesign } from '@cio/certificates';
  import { formatVerifyCode } from '@cio/utils/certificate/verify-code';
  import { resolveCertificateStatus } from '@cio/utils/certificate/certificate-status';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgDomain } from '$lib/utils/store/org';
  import { learningPathApi } from '../../api';
  import { pathCertificateApi } from '../../api/certificates.svelte';
  import { getPathMemberDisplayEmail, obscurePathMemberEmail } from '../../utils/path-people-utils';
  import type { LearningPathMemberItem, PathMemberCertificate } from '../../utils/types';

  interface Props {
    open: boolean;
    member: LearningPathMemberItem | null;
    onChanged: (profileId: string, certificate: PathMemberCertificate) => void;
  }

  let { open = $bindable(false), member, onChanged }: Props = $props();

  const REVOKE_REASON_MAX_LENGTH = 500;

  const REVOKE_REASONS = [
    { value: 'Issued by mistake', labelKey: 'course.navItem.people.certificate_drawer.reason_issued_by_mistake' },
    {
      value: 'Assessment not passed',
      labelKey: 'course.navItem.people.certificate_drawer.reason_assessment_not_passed'
    },
    { value: 'Fraud or policy violation', labelKey: 'course.navItem.people.certificate_drawer.reason_fraud' },
    { value: 'Learner request', labelKey: 'course.navItem.people.certificate_drawer.reason_learner_request' },
    { value: 'Other', labelKey: 'course.navItem.people.certificate_drawer.reason_other' }
  ] as const;

  let revokeDialogOpen = $state(false);
  let selectedRevokeReason = $state('');
  let revokeNote = $state('');
  let copiedVerifyCode = $state(false);

  const path = $derived(learningPathApi.currentPath);
  const details = $derived(pathCertificateApi.details);
  const learnerName = $derived(member?.fullName ?? (member ? getPathMemberDisplayEmail(member) : ''));
  const design = $derived(resolveCertificateDesign(path?.certificate));
  const canConfirmRevoke = $derived(
    Boolean(selectedRevokeReason) && (selectedRevokeReason !== 'Other' || Boolean(revokeNote.trim()))
  );

  function resetRevokeForm() {
    selectedRevokeReason = '';
    revokeNote = '';
  }

  function handleRevokeDialogOpenChange(isOpen: boolean) {
    revokeDialogOpen = isOpen;

    if (!isOpen) resetRevokeForm();
  }

  async function copyVerifyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      copiedVerifyCode = true;
      setTimeout(() => {
        copiedVerifyCode = false;
      }, 2000);
    } catch (error) {
      console.error('Failed to copy verify code:', error);
    }
  }

  async function syncAfterChange(pathId: string, profileId: string, certificate: PathMemberCertificate) {
    const rowCertificate: PathMemberCertificate = {
      id: certificate.id,
      verifyCode: certificate.verifyCode,
      issuedAt: certificate.issuedAt,
      expiresAt: certificate.expiresAt,
      revokedAt: certificate.revokedAt
    };

    onChanged(profileId, rowCertificate);

    if (member?.profileId !== profileId) return;

    await pathCertificateApi.loadDetails(pathId, profileId);
  }

  async function handleRevoke() {
    const profileId = member?.profileId;

    if (!path || !details || !profileId || !canConfirmRevoke) return;

    const pathId = path.id;
    const reason = selectedRevokeReason === 'Other' ? revokeNote.trim() : selectedRevokeReason;
    const revoked = await pathCertificateApi.revoke(pathId, details.certificate.id, reason);

    if (!revoked) return;

    handleRevokeDialogOpenChange(false);
    await syncAfterChange(pathId, profileId, revoked);
  }

  async function handleReinstate() {
    const profileId = member?.profileId;

    if (!path || !details || !profileId) return;

    const pathId = path.id;
    const reinstated = await pathCertificateApi.reinstate(pathId, details.certificate.id);

    if (!reinstated) return;

    await syncAfterChange(pathId, profileId, reinstated);
  }
</script>

<Sheet.Root bind:open>
  <Sheet.Content hideClose class="flex flex-col overflow-hidden p-0 sm:max-w-[580px]">
    <div class="ui:bg-background sticky top-0 z-10 flex shrink-0 items-start gap-3 border-b px-6 py-4">
      <div class="ui:bg-muted flex size-10 shrink-0 items-center justify-center rounded-full text-sm font-medium">
        {learnerName.charAt(0) || '?'}
      </div>
      <div class="min-w-0 flex-1">
        <h2 class="truncate text-base font-semibold">{learnerName}</h2>
        <p class="ui:text-muted-foreground truncate text-sm">
          {member ? obscurePathMemberEmail(getPathMemberDisplayEmail(member)) : ''}
        </p>
      </div>
      <HoverableItem>
        {#snippet children(isHovered)}
          <button
            class="ui:ring-offset-background ui:focus-visible:ring-ring flex size-7 shrink-0 items-center justify-center rounded-xs opacity-70 transition-opacity hover:opacity-100 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden"
            aria-label={$t('course.navItem.people.certificate_drawer.close')}
            onclick={() => (open = false)}
          >
            <CloseIcon {isHovered} />
          </button>
        {/snippet}
      </HoverableItem>
    </div>

    <div class="flex-1 space-y-6 overflow-y-auto px-4 pt-4">
      {#if pathCertificateApi.isLoadingDetails}
        <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.people.certificate_drawer.loading')}</p>
      {:else if !details}
        <p class="ui:text-muted-foreground text-sm">{$t('course.navItem.people.certificate_drawer.empty')}</p>
      {:else}
        {@const cert = details.certificate}
        {@const status = resolveCertificateStatus({ revokedAt: cert.revokedAt, expiresAt: cert.expiresAt })}
        {@const issuedDate = new Date(cert.issuedAt).toLocaleDateString()}
        {@const verifyCode = cert.verifyCode ? formatVerifyCode(cert.verifyCode) : null}
        {@const verifyUrl = verifyCode
          ? `${($currentOrgDomain || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')}/verify?code=${encodeURIComponent(verifyCode)}`
          : null}

        <div class="ui:border-border ui:bg-muted w-full rounded-md border p-3">
          <div
            class="ui:bg-background relative w-full overflow-hidden rounded-lg border shadow-sm"
            style:opacity={status === 'revoked' ? '0.62' : status === 'expired' ? '0.85' : '1'}
            style:filter={status === 'revoked' ? 'grayscale(1)' : 'none'}
          >
            <div class="aspect-[1100/780] w-full">
              <Certificate.Preview
                {design}
                data={{
                  recipientName: details.profile?.fullname ?? learnerName,
                  courseName: path?.name ?? '',
                  courseDescription: design.descriptionOverride || path?.description || '',
                  orgName: $currentOrg.name || '',
                  orgLogoUrl: $currentOrg.avatarUrl || undefined,
                  date: issuedDate,
                  certificateId: cert.certificateId,
                  verifyCode,
                  verifyUrl
                }}
              />
            </div>
            {#if status === 'revoked'}
              <div class="pointer-events-none absolute inset-0 grid place-items-center">
                <span
                  class="ui:border-destructive ui:text-destructive ui:bg-background/80 rotate-[-12deg] rounded-md border-4 px-4 py-1 text-2xl font-extrabold tracking-widest uppercase opacity-80 backdrop-blur-sm"
                  >{$t('course.navItem.people.certificate_drawer.status_revoked')}</span
                >
              </div>
            {:else if status === 'expired'}
              <div class="pointer-events-none absolute inset-0 grid place-items-center">
                <span
                  class="ui:bg-background/80 rotate-[-12deg] rounded-md border-4 border-amber-600 px-4 py-1 text-2xl font-extrabold tracking-widest text-amber-600 uppercase opacity-80 backdrop-blur-sm"
                  >{$t('course.navItem.people.certificate_drawer.status_expired')}</span
                >
              </div>
            {/if}
          </div>
          <p class="ui:text-muted-foreground mt-2 text-left text-xs">
            {$t('course.navItem.people.certificate_drawer.as_learner_sees')}
          </p>
        </div>

        <div class="space-y-4">
          <h3 class="text-xs font-semibold tracking-wider uppercase">
            {$t('course.navItem.people.certificate_drawer.heading')}
          </h3>
          <dl class="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 text-sm">
            <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.status')}</dt>
            <dd>
              {#if status === 'valid'}
                <Badge class="border-emerald-200 bg-emerald-50 text-emerald-700"
                  >{$t('course.navItem.people.certificate_drawer.status_valid')}</Badge
                >
              {:else if status === 'expired'}
                <Badge class="border-amber-200 bg-amber-50 text-amber-700"
                  >{$t('course.navItem.people.certificate_drawer.status_expired')}</Badge
                >
              {:else}
                <Badge variant="destructive">{$t('course.navItem.people.certificate_drawer.status_revoked')}</Badge>
              {/if}
            </dd>
            <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.code')}</dt>
            <dd class="flex items-center gap-2 font-mono font-semibold tracking-wider">
              {verifyCode ?? '—'}
              {#if verifyCode}
                <Tooltip.Provider>
                  <Tooltip.Root>
                    <Tooltip.Trigger>
                      {#snippet child({ props })}
                        <Button
                          variant="secondary"
                          size="icon"
                          class="size-7 shrink-0"
                          aria-label={copiedVerifyCode
                            ? $t('course.navItem.people.certificate_drawer.copied')
                            : $t('course.navItem.people.certificate_drawer.copy_code')}
                          onclick={() => copyVerifyCode(verifyCode)}
                          {...props}
                        >
                          {#if copiedVerifyCode}
                            <CheckIcon class="size-3.5 text-emerald-600" />
                          {:else}
                            <CopyIcon class="size-3.5" />
                          {/if}
                        </Button>
                      {/snippet}
                    </Tooltip.Trigger>
                    <Tooltip.Content side="top">
                      {copiedVerifyCode
                        ? $t('course.navItem.people.certificate_drawer.copied')
                        : $t('course.navItem.people.certificate_drawer.copy_code')}
                    </Tooltip.Content>
                  </Tooltip.Root>
                </Tooltip.Provider>
              {/if}
            </dd>
            <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.issued')}</dt>
            <dd>{issuedDate}</dd>
            <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.expires')}</dt>
            <dd>
              {cert.expiresAt
                ? new Date(cert.expiresAt).toLocaleDateString()
                : $t('course.navItem.people.certificate_drawer.does_not_expire')}
            </dd>
          </dl>
        </div>

        {#if cert.revokedAt}
          <div class="space-y-4 border-t pt-4">
            <h3 class="text-xs font-semibold tracking-wider uppercase">
              {$t('course.navItem.people.certificate_drawer.revocation')}
            </h3>
            <dl class="grid grid-cols-[120px_1fr] gap-x-3 gap-y-2 text-sm">
              <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.revoked_by')}</dt>
              <dd>{cert.revokedByName ?? $t('course.navItem.people.certificate_drawer.revoked_by_system')}</dd>
              <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.on')}</dt>
              <dd>{new Date(cert.revokedAt).toLocaleDateString()}</dd>
              {#if cert.revokeReason}
                <dt class="ui:text-muted-foreground">{$t('course.navItem.people.certificate_drawer.reason')}</dt>
                <dd>{cert.revokeReason}</dd>
              {/if}
            </dl>
          </div>
        {/if}

        <div class="space-y-3 border-t pt-4">
          <h3 class="text-xs font-semibold tracking-wider uppercase">
            {$t('course.navItem.people.certificate_drawer.activity')}
          </h3>
          <ul class="space-y-3">
            {#each details.events as event (event.id)}
              <li class="flex gap-3">
                {#if event.action === 'revoked'}
                  <span
                    class="ui:bg-destructive/10 ui:text-destructive flex size-6 items-center justify-center rounded-full"
                    >✕</span
                  >
                {:else}
                  <span class="flex size-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700"
                    >↺</span
                  >
                {/if}
                <div>
                  <p class="text-sm font-medium">
                    {event.action === 'revoked'
                      ? $t('course.navItem.people.certificate_drawer.activity_revoked')
                      : $t('course.navItem.people.certificate_drawer.activity_reinstated')}
                  </p>
                  <p class="ui:text-muted-foreground text-xs">
                    {[event.actorName, event.reason, new Date(event.createdAt).toLocaleDateString()]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </li>
            {/each}
            <li class="flex gap-3">
              <span class="flex size-6 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">✓</span>
              <div>
                <p class="text-sm font-medium">{$t('course.navItem.people.certificate_drawer.activity_issued')}</p>
                <p class="ui:text-muted-foreground text-xs">
                  {$t('course.navItem.people.certificate_drawer.activity_issued_desc', { date: issuedDate })}
                </p>
              </div>
            </li>
          </ul>
        </div>

        <div class="ui:bg-background sticky bottom-0 z-10 -mx-4 -mb-4 flex justify-end gap-2 border-t px-4 py-3">
          {#if status !== 'revoked'}
            <Button
              variant="destructive"
              size="sm"
              testId="path-cert-revoke"
              onclick={() => {
                resetRevokeForm();
                revokeDialogOpen = true;
              }}>{$t('course.navItem.people.certificate_drawer.revoke')}</Button
            >
          {:else}
            <Button
              variant="outline"
              size="sm"
              testId="path-cert-reinstate"
              onclick={handleReinstate}
              disabled={pathCertificateApi.isMutating}
              >{$t('course.navItem.people.certificate_drawer.reinstate')}</Button
            >
          {/if}
          <Button variant="outline" size="sm" onclick={() => (open = false)}
            >{$t('course.navItem.people.certificate_drawer.close')}</Button
          >
        </div>
      {/if}
    </div>
  </Sheet.Content>
</Sheet.Root>

<Dialog.Root open={revokeDialogOpen} onOpenChange={handleRevokeDialogOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('course.navItem.people.certificate_drawer.dialog_title')}</Dialog.Title>
      <Dialog.Description>{$t('course.navItem.people.certificate_drawer.dialog_description')}</Dialog.Description>
    </Dialog.Header>
    <div class="space-y-4 py-2">
      <div>
        <Label>{$t('course.navItem.people.certificate_drawer.reason_label')}</Label>
        <div class="mt-2 flex flex-wrap gap-2">
          {#each REVOKE_REASONS as reason (reason.value)}
            <Button
              variant={selectedRevokeReason === reason.value ? 'default' : 'outline'}
              size="sm"
              class="rounded-full shadow-none"
              onclick={() => {
                selectedRevokeReason = reason.value;

                if (reason.value !== 'Other') revokeNote = '';
              }}
            >
              {$t(reason.labelKey)}
            </Button>
          {/each}
        </div>
      </div>
      {#if selectedRevokeReason === 'Other'}
        <div>
          <Label for="path-revoke-note">{$t('course.navItem.people.certificate_drawer.note_label')}</Label>
          <Textarea
            id="path-revoke-note"
            bind:value={revokeNote}
            rows={3}
            maxlength={REVOKE_REASON_MAX_LENGTH}
            placeholder={$t('course.navItem.people.certificate_drawer.note_placeholder')}
            class="mt-2 max-h-60 min-h-20"
          />
          <p class="ui:text-muted-foreground mt-1 text-right text-xs">
            {revokeNote.length}/{REVOKE_REASON_MAX_LENGTH}
          </p>
        </div>
      {/if}
      <ul class="ui:border-border ui:text-muted-foreground space-y-2.5 border-t pt-4 text-[13px]">
        <li class="flex items-start gap-2">
          <InfoIcon class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{$t('course.navItem.people.certificate_drawer.bullet_revoked_public')}</span>
        </li>
        <li class="flex items-start gap-2">
          <DownloadIcon class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{$t('course.navItem.people.certificate_drawer.bullet_no_download')}</span>
        </li>
        <li class="flex items-start gap-2">
          <RotateCcwIcon class="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          <span>{$t('course.navItem.people.certificate_drawer.bullet_reinstate')}</span>
        </li>
      </ul>
    </div>
    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => handleRevokeDialogOpenChange(false)}
        >{$t('course.navItem.people.certificate_drawer.cancel')}</Button
      >
      <Button
        variant="destructive"
        size="sm"
        testId="path-cert-revoke-confirm"
        onclick={handleRevoke}
        disabled={pathCertificateApi.isMutating || !canConfirmRevoke}
        loading={pathCertificateApi.isMutating}>{$t('course.navItem.people.certificate_drawer.confirm_revoke')}</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
