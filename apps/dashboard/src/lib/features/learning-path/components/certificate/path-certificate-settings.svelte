<script lang="ts">
  import { Switch } from '@cio/ui/base/switch';
  import { Input } from '@cio/ui/base/input';
  import * as Field from '@cio/ui/base/field';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { CertificateSettingsView } from '$features/ui/certificate';
  import { learningPathApi } from '$features/learning-path/api';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgDomain, isFreePlan } from '$lib/utils/store/org';

  interface Props {
    errors?: Record<string, string>;
  }

  let { errors = {} }: Props = $props();

  const path = $derived(learningPathApi.currentPath);
  const expiresAfterMonths = $derived(path?.certificate?.expiresAfterMonths ?? null);
  const certificatesExpire = $derived(expiresAfterMonths != null);
  const verifyAddressExample = $derived(`${$currentOrgDomain.replace(/\/$/, '')}/verify?code=XXXX-XXXX`);

  function handleUpdate(patch: {
    isDownloadable?: boolean;
    emailMessage?: string | null;
    expiresAfterMonths?: number | null;
  }) {
    if (!learningPathApi.currentPath) return;

    learningPathApi.currentPath.certificate = {
      ...(learningPathApi.currentPath.certificate ?? {}),
      ...patch
    };
  }

  function onExpireToggle(checked: boolean) {
    handleUpdate({ expiresAfterMonths: checked ? 12 : null });
  }

  function onMonthsChange(months: number | null) {
    if (months === null) return;

    handleUpdate({ expiresAfterMonths: months });
  }
</script>

<CertificateSettingsView
  isDownloadable={Boolean(path?.certificate?.isDownloadable)}
  emailMessage={path?.certificate?.emailMessage ?? null}
  emailMessagePlaceholder={$t('learningPath.certificate.email_message_placeholder')}
  onUpdate={handleUpdate}
  toggleTestId="path-cert-enable"
  {errors}
>
  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('course.certification.validity_heading')}</Field.Legend>
    <Field.Field orientation="horizontal">
      <Switch
        id="path-certificate-expire-toggle"
        checked={certificatesExpire}
        onCheckedChange={onExpireToggle}
        disabled={$isFreePlan}
      />
      <div class="flex-1">
        <Field.Label for="path-certificate-expire-toggle" class="text-gray-600">
          {$t('course.certification.validity_toggle')}
        </Field.Label>
      </div>
    </Field.Field>
    {#if certificatesExpire}
      <Field.Field>
        <div class="flex items-center gap-2">
          <span class="ui:text-muted-foreground text-sm">{$t('course.certification.validity_expires')}</span>
          <NumberField
            value={expiresAfterMonths}
            min={1}
            max={120}
            integer
            isDisabled={$isFreePlan}
            onValueChange={onMonthsChange}
            className="w-20"
            testId="path-cert-expire-months"
          />
          <span class="ui:text-muted-foreground text-sm">{$t('course.certification.validity_months_suffix')}</span>
        </div>
        <p class="ui:text-muted-foreground mt-2 text-xs">
          {$t('course.certification.validity_hint_expires', { months: String(expiresAfterMonths ?? 12) })}
        </p>
      </Field.Field>
    {:else}
      <p class="ui:text-muted-foreground text-sm">{$t('course.certification.validity_never')}</p>
    {/if}
  </Field.Set>

  <Field.Separator />

  <Field.Set>
    <Field.Legend>{$t('course.certification.public_verification_heading')}</Field.Legend>
    <p class="ui:text-muted-foreground text-sm">{$t('course.certification.public_verification_description')}</p>
    <Field.Field>
      <Input
        readonly
        value={verifyAddressExample}
        class="font-mono text-sm"
        aria-label={$t('course.certification.verification_address')}
      />
    </Field.Field>
  </Field.Set>
</CertificateSettingsView>
