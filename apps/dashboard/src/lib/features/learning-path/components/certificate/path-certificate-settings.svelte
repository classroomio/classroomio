<script lang="ts">
  import * as Field from '@cio/ui/base/field';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { Label } from '@cio/ui/base/label';
  import { CertificateSettingsView } from '$features/ui/certificate';
  import { learningPathApi } from '$features/learning-path/api';
  import { snackbar } from '$features/ui/snackbar/store';
  import { isFreePlan } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    errors?: Record<string, string>;
  }

  let { errors = {} }: Props = $props();

  const AWARD_BOTH = 'path_and_courses';
  const AWARD_PATH_ONLY = 'path_only';

  let isSavingAward = $state(false);

  const path = $derived(learningPathApi.currentPath);
  const awardChoice = $derived(path?.certificate?.replacesCourseCertificates ? AWARD_PATH_ONLY : AWARD_BOTH);

  function handleUpdate(patch: { isDownloadable?: boolean; emailMessage?: string | null }) {
    if (!learningPathApi.currentPath) return;

    learningPathApi.currentPath.certificate = {
      ...(learningPathApi.currentPath.certificate ?? {}),
      ...patch
    };
  }

  async function handleAwardChange(value: string) {
    if (!path || value === awardChoice) return;

    isSavingAward = true;

    try {
      const saved = await learningPathApi.setReplacesCourseCertificates(path.id, value === AWARD_PATH_ONLY);
      if (saved) {
        snackbar.success('learningPath.certificate.award.saved');
      } else {
        snackbar.error('learningPath.certificate.award.save_failed');
      }
    } finally {
      isSavingAward = false;
    }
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
  <Field.Set>
    <Field.Legend>{$t('learningPath.certificate.award.legend')}</Field.Legend>
    <Field.Description>{$t('learningPath.certificate.award.desc')}</Field.Description>
    <Field.Field>
      <RadioGroup.Root value={awardChoice} onValueChange={handleAwardChange} disabled={$isFreePlan || isSavingAward}>
        <div class="flex flex-col gap-3">
          <div class="flex items-center gap-2">
            <RadioGroup.Item value={AWARD_BOTH} id="path-cert-award-both" />
            <Label for="path-cert-award-both">{$t('learningPath.certificate.award.path_and_courses')}</Label>
          </div>
          <div class="flex items-center gap-2">
            <RadioGroup.Item value={AWARD_PATH_ONLY} id="path-cert-award-path-only" />
            <Label for="path-cert-award-path-only">{$t('learningPath.certificate.award.path_only')}</Label>
          </div>
        </div>
      </RadioGroup.Root>
      {#if awardChoice === AWARD_PATH_ONLY}
        <Field.Description>{$t('learningPath.certificate.award.path_only_note')}</Field.Description>
      {/if}
    </Field.Field>
  </Field.Set>
</CertificateSettingsView>
