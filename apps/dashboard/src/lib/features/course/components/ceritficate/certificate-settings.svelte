<script lang="ts">
  import { Switch } from '@cio/ui/base/switch';
  import { Input } from '@cio/ui/base/input';
  import * as Field from '@cio/ui/base/field';
  import { CertificateSettingsView } from '$features/ui/certificate';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api';
  import { currentOrgDomain, isFreePlan } from '$lib/utils/store/org';
  import CompletionRulesSummary from './completion-rules-summary.svelte';
  import CertificateRequestsSheet from './certificate-requests-sheet.svelte';

  type Props = {
    errors: Record<string, string>;
  };

  let { errors }: Props = $props();

  const isComplianceCourse = $derived(courseApi.course?.type === 'COMPLIANCE');
  const expiresAfterMonths = $derived(courseApi.course?.certificate?.expiresAfterMonths ?? null);
  const certificatesExpire = $derived(expiresAfterMonths != null);
  const verifyAddressExample = $derived(`${$currentOrgDomain.replace(/\/$/, '')}/verify?code=XXXX-XXXX`);

  function handleUpdate(patch: Partial<NonNullable<NonNullable<typeof courseApi.course>['certificate']>>) {
    if (!courseApi.course) return;

    if ('emailMessage' in patch) {
      delete errors['certificate.emailMessage'];
    }

    courseApi.course.certificate = {
      ...(courseApi.course.certificate ?? {}),
      ...patch
    };
  }

  function onExpireToggle(checked: boolean) {
    handleUpdate({ expiresAfterMonths: checked ? 12 : null });
  }

  function onMonthsInput(e: Event) {
    const value = parseInt((e.currentTarget as HTMLInputElement).value, 10);
    if (Number.isNaN(value)) return;

    handleUpdate({ expiresAfterMonths: Math.max(1, Math.min(120, value)) });
  }
</script>

<CertificateSettingsView
  isDownloadable={Boolean(courseApi.course?.certificate?.isDownloadable)}
  emailMessage={courseApi.course?.certificate?.emailMessage ?? null}
  onUpdate={handleUpdate}
  {errors}
>
  <CompletionRulesSummary />

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('course.certification.validity_heading')}</Field.Legend>
    {#if isComplianceCourse}
      <p class="text-muted-foreground text-sm">{$t('course.certification.validity_compliance_note')}</p>
    {:else}
      <Field.Field orientation="horizontal">
        <Switch
          id="certificate-expire-toggle"
          checked={certificatesExpire}
          onCheckedChange={onExpireToggle}
          disabled={$isFreePlan}
        />
        <div class="flex-1">
          <Field.Label for="certificate-expire-toggle" class="text-gray-600">
            {$t('course.certification.validity_toggle')}
          </Field.Label>
        </div>
      </Field.Field>
      {#if certificatesExpire}
        <Field.Field>
          <div class="flex items-center gap-2">
            <span class="text-muted-foreground text-sm">{$t('course.certification.validity_expires')}</span>
            <Input
              id="certificate-expire-months"
              type="number"
              min="1"
              max="120"
              value={String(expiresAfterMonths ?? 12)}
              oninput={onMonthsInput}
              disabled={$isFreePlan}
              class="w-20"
            />
            <span class="text-muted-foreground text-sm">{$t('course.certification.validity_months_suffix')}</span>
          </div>
          <p class="text-muted-foreground mt-2 text-xs">
            {$t('course.certification.validity_hint_expires', { months: String(expiresAfterMonths ?? 12) })}
          </p>
        </Field.Field>
      {:else}
        <p class="text-muted-foreground text-sm">{$t('course.certification.validity_never')}</p>
      {/if}
    {/if}
  </Field.Set>

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('course.certification.public_verification_heading')}</Field.Legend>
    <p class="text-muted-foreground text-sm">{$t('course.certification.public_verification_description')}</p>
    <Field.Field>
      <Input
        readonly
        value={verifyAddressExample}
        class="font-mono text-sm"
        aria-label={$t('course.certification.verification_address')}
      />
    </Field.Field>
  </Field.Set>

  {#if courseApi.course?.id}
    <Field.Separator />

    <Field.Set>
      <CertificateRequestsSheet courseId={courseApi.course.id} />
    </Field.Set>
  {/if}
</CertificateSettingsView>
