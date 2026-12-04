<script lang="ts">
  import { currentOrg, hasBasicAuthSettingsAccess, isEnterprisePlan } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { Textarea } from '@cio/ui/base/textarea';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { orgApi } from '$features/org/api/org.svelte';
  import * as Alert from '@cio/ui/base/alert';
  import { UpgradeLock } from '$features/ui';
  import { PLAN_FEATURE } from '@cio/utils/plans';

  interface Props {
    hasUnsavedChanges?: boolean;
  }

  let { hasUnsavedChanges = $bindable(false) }: Props = $props();

  // Auth settings state - synced with store
  let disableSignup = $state($currentOrg?.disableSignup ?? false);
  let disableSignupMessage = $state($currentOrg?.disableSignupMessage ?? '');
  let allowPublicSignups = $state(!$currentOrg?.settings?.signup?.inviteOnly);
  let disableEmailPassword = $state($currentOrg?.disableEmailPassword ?? false);
  let disableGoogleAuth = $state($currentOrg?.disableGoogleAuth ?? false);
  let internalEnrollmentOnly = $state($currentOrg?.settings?.internalEnrollmentOnly ?? false);
  let isSaving = $state(false);

  // Sync with store when it changes
  $effect(() => {
    if ($currentOrg) {
      disableSignup = $currentOrg.disableSignup ?? false;
      disableSignupMessage = $currentOrg.disableSignupMessage ?? '';
      allowPublicSignups = !$currentOrg.settings?.signup?.inviteOnly;
      disableEmailPassword = $currentOrg.disableEmailPassword ?? false;
      disableGoogleAuth = $currentOrg.disableGoogleAuth ?? false;
      internalEnrollmentOnly = $currentOrg.settings?.internalEnrollmentOnly ?? false;
    }
  });

  let currentAllowPublicSignups = $derived(!$currentOrg?.settings?.signup?.inviteOnly);

  let hasChanges = $derived(
    disableSignup !== ($currentOrg?.disableSignup ?? false) ||
      disableSignupMessage !== ($currentOrg?.disableSignupMessage ?? '') ||
      allowPublicSignups !== currentAllowPublicSignups ||
      disableEmailPassword !== ($currentOrg?.disableEmailPassword ?? false) ||
      disableGoogleAuth !== ($currentOrg?.disableGoogleAuth ?? false) ||
      internalEnrollmentOnly !== ($currentOrg?.settings?.internalEnrollmentOnly ?? false)
  );

  $effect(() => {
    hasUnsavedChanges = hasChanges;
  });

  export async function handleSave() {
    if (!$currentOrg) return;

    isSaving = true;
    // Merge with existing settings to avoid overwriting other keys
    const existingSettings = ($currentOrg.settings as Record<string, unknown>) || {};
    const existingSignup = (existingSettings.signup as Record<string, unknown>) || {};

    await orgApi.update(
      $currentOrg.id,
      {
        disableSignup,
        disableSignupMessage,
        settings: {
          ...existingSettings,
          signup: {
            ...existingSignup,
            inviteOnly: !allowPublicSignups
          },
          internalEnrollmentOnly
        },
        disableEmailPassword,
        disableGoogleAuth
      },
      {
        onSuccess: () => {
          snackbar.success(t.get('snackbar.success_update'));
        }
      }
    );
    isSaving = false;
  }

  export function handleDiscard() {
    if (!$currentOrg) return;

    disableSignup = $currentOrg.disableSignup ?? false;
    disableSignupMessage = $currentOrg.disableSignupMessage ?? '';
    allowPublicSignups = !$currentOrg.settings?.signup?.inviteOnly;
    disableEmailPassword = $currentOrg.disableEmailPassword ?? false;
    disableGoogleAuth = $currentOrg.disableGoogleAuth ?? false;
    internalEnrollmentOnly = $currentOrg.settings?.internalEnrollmentOnly ?? false;
    hasUnsavedChanges = false;
  }
</script>

<Field.Group class="w-full max-w-2xl! px-2">
  <Field.Set>
    <Field.Legend class="flex items-center gap-2">
      <LockIcon class="size-5" />
      {$t('settings.auth.general.heading')}
    </Field.Legend>
    <Field.Description>
      {$t('settings.auth.general.description')}
    </Field.Description>

    <div class="mt-4 space-y-4">
      <!-- Disable Signup -->
      <Field.Field orientation="horizontal">
        <Switch bind:checked={disableSignup} disabled={!$isEnterprisePlan || isSaving} />
        <div class="space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.disable_signup.label')}
            <UpgradeLock locked={!$isEnterprisePlan} feature={PLAN_FEATURE.SSO} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.disable_signup.description')}
          </Field.Description>
        </div>
      </Field.Field>

      <!-- Allow Public Signups (invite-only when off) -->
      <Field.Field orientation="horizontal">
        <Switch bind:checked={allowPublicSignups} disabled={!$hasBasicAuthSettingsAccess || isSaving} />
        <div class="space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.allow_public_signups.label')}
            <UpgradeLock locked={!$hasBasicAuthSettingsAccess} feature={PLAN_FEATURE.BASIC_AUTH_SETTINGS} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.allow_public_signups.description')}
          </Field.Description>
        </div>
      </Field.Field>

      <!-- Internal Enrollment Only -->
      <Field.Field orientation="horizontal">
        <Switch bind:checked={internalEnrollmentOnly} disabled={!$hasBasicAuthSettingsAccess || isSaving} />
        <div class="space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.internal_enrollment_only.label')}
            <UpgradeLock locked={!$hasBasicAuthSettingsAccess} feature={PLAN_FEATURE.BASIC_AUTH_SETTINGS} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.internal_enrollment_only.description')}
          </Field.Description>
        </div>
      </Field.Field>

      <!-- Signup Disabled Message (shown when disableSignup is true) -->
      {#if disableSignup}
        <Field.Field>
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.disable_signup_message.label')}
            <UpgradeLock locked={!$isEnterprisePlan} feature={PLAN_FEATURE.SSO} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.disable_signup_message.description')}
          </Field.Description>
          <Textarea
            bind:value={disableSignupMessage}
            placeholder={$t('settings.auth.general.disable_signup_message.placeholder')}
            class="mt-2 w-full"
            disabled={!$isEnterprisePlan || isSaving}
            rows={3}
          />
        </Field.Field>
      {/if}

      <!-- Disable Email/Password Login -->
      <Field.Field orientation="horizontal">
        <Switch bind:checked={disableEmailPassword} disabled={!$isEnterprisePlan || isSaving} />
        <div class="space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.disable_email_password.label')}
            <UpgradeLock locked={!$isEnterprisePlan} feature={PLAN_FEATURE.SSO} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.disable_email_password.description')}
          </Field.Description>
        </div>
      </Field.Field>

      <!-- Disable Google Auth -->
      <Field.Field orientation="horizontal">
        <Switch bind:checked={disableGoogleAuth} disabled={!$isEnterprisePlan || isSaving} />
        <div class="space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.auth.general.disable_google_auth.label')}
            <UpgradeLock locked={!$isEnterprisePlan} feature={PLAN_FEATURE.SSO} />
          </Field.Label>
          <Field.Description>
            {$t('settings.auth.general.disable_google_auth.description')}
          </Field.Description>
        </div>
      </Field.Field>
    </div>
  </Field.Set>

  <Field.Separator />

  <!-- Info Box -->
  <Alert.Callout
    variant="information"
    title={$t('settings.auth.general.note_title')}
    description={$t('settings.auth.general.note_description')}
    class="w-full"
  />
</Field.Group>
