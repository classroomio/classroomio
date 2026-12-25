<script lang="ts">
  import { onMount } from 'svelte';
  import DownloadIcon from '@lucide/svelte/icons/download';
  import ImageIcon from '@lucide/svelte/icons/image';

  import { profile } from '$lib/utils/store/user';
  import { canUseCertificates, currentOrg } from '$lib/utils/store/org';
  import { Button } from '@cio/ui/base/button';
  import { Empty } from '@cio/ui/custom/empty';
  import { REQUIRED_COURSE_COMPLETION_PERCENT } from '@cio/utils/functions/course-progression';
  import { t } from '$lib/utils/functions/translations';
  import { courseApi } from '$features/course/api';
  import { snackbar } from '$features/ui/snackbar/store';
  import { slugifyForFilename } from '@cio/utils/functions';
  import { classroomio } from '$lib/utils/services/api';
  import { PluginActionRenderer } from '$features/plugins/components';
  import type { CertificationEvaluationData } from '$features/course/utils/types';
  import { normalizeCertificateIssuedAt, formatBlockerMessage } from '$features/course/utils/certificate-utils';
  import { updateCourseCompletionModal } from '$features/course/store/course-completion-modal';

  let isLoading = $state(false);
  let isPngLoading = $state(false);
  let isCourseComplete = $state(false);
  let canDownloadCertificate = $state(false);
  let evaluation = $state<CertificationEvaluationData | null>(null);

  let courseId = $derived(courseApi.course?.id ?? '');
  let certificateStatus = $derived(evaluation?.certificateStatus ?? null);
  let canDownload = $derived(canDownloadCertificate && $canUseCertificates && certificateStatus !== 'revoked');
  let certificateActionContext = $derived.by(() => {
    const issuedAt = normalizeCertificateIssuedAt(evaluation?.certificateEarnedAt);
    const issuedDate = issuedAt ? new Date(issuedAt) : null;
    const hasValidIssuedDate = issuedDate !== null && !Number.isNaN(issuedDate.getTime());

    return {
      courseId,
      courseTitle: courseApi.course?.title ?? '',
      certificateName: courseApi.course?.title ?? '',
      organizationName: $currentOrg.name ?? '',
      learnerName: $profile.fullname ?? '',
      issuedAt,
      issueYear: hasValidIssuedDate ? issuedDate.getUTCFullYear() : undefined,
      issueMonth: hasValidIssuedDate ? issuedDate.getUTCMonth() + 1 : undefined
    };
  });

  function buildBody() {
    return {
      studentName: $profile.fullname || 'Recipient',
      studentId: $profile.id || undefined,
      issuedAt: normalizeCertificateIssuedAt(evaluation?.certificateEarnedAt)
    } as const;
  }

  async function triggerSave(blob: Blob, filename: string) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    document.body.append(link);
    link.download = filename;
    link.href = url;
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  const downLoadCertificate = async () => {
    if (!canDownload || !courseId) return;

    isLoading = true;
    try {
      const response = await classroomio.course[':courseId']['download']['certificate']['$post']({
        param: { courseId },
        json: buildBody()
      });
      const blobResponse = await response.blob();
      await triggerSave(
        new Blob([blobResponse], { type: 'application/pdf' }),
        `certificate-${slugifyForFilename(courseApi.course?.title ?? 'course')}.pdf`
      );
    } catch (error) {
      console.error('Error downloading', error);
      snackbar.error('course.navItem.certificates.unexpected_error');
    }

    isLoading = false;
  };

  const downloadCertificateImage = async () => {
    if (!canDownload || !courseId) return;

    isPngLoading = true;
    try {
      const response = await classroomio.course[':courseId']['download']['certificate']['png']['$post']({
        param: { courseId },
        json: buildBody()
      });
      const blobResponse = await response.blob();
      await triggerSave(
        new Blob([blobResponse], { type: 'image/png' }),
        `certificate-${slugifyForFilename(courseApi.course?.title ?? 'course')}.png`
      );
    } catch (error) {
      console.error('Error downloading image', error);
      snackbar.error('course.navItem.certificates.unexpected_error');
    }

    isPngLoading = false;
  };

  const loadEvaluation = async () => {
    if (!courseId) return;
    isLoading = true;
    const res = await courseApi.getCertificationEvaluation(courseId);
    if (res?.data) {
      evaluation = res.data;
      isCourseComplete = res.data.completedAt != null;
      canDownloadCertificate = res.data.certificateEarnedAt != null;

      if (res.data.isNewCompletion && courseId) {
        updateCourseCompletionModal(courseId, 'eligible', res.data);
      }
    }
    isLoading = false;
  };

  onMount(() => {
    loadEvaluation();
  });

  let title = $derived.by(() => {
    if (!isCourseComplete) return 'course.navItem.certificates.complete_to_download_title';
    if (!$canUseCertificates) return 'course.completion.modal.title';
    if (certificateStatus === 'revoked') return 'course.navItem.certificates.revoked_title';

    return 'course.navItem.certificates.unlocked_certificate';
  });

  let progressLines = $derived.by(() => {
    if (!evaluation) {
      return [
        t.get('course.certificates.progress_hint', {
          current: 0,
          required: REQUIRED_COURSE_COMPLETION_PERCENT
        })
      ];
    }
    const blockers = evaluation.blockers ?? [];
    if (blockers.length > 0) {
      return blockers.map((b) => formatBlockerMessage(b));
    }
    return [
      t.get('course.certificates.progress_hint', {
        current: evaluation.progressPercent,
        required: REQUIRED_COURSE_COMPLETION_PERCENT
      })
    ];
  });
</script>

<div class="flex-1">
  <Empty title={$t(title)} icon={DownloadIcon} variant="page">
    <div class="ui:text-muted-foreground mx-auto mb-4 max-w-md space-y-2 text-center text-sm">
      {#if certificateStatus === 'revoked'}
        <p class="text-destructive font-medium">
          {$t('course.navItem.certificates.revoked_message', { org: $currentOrg.name })}
        </p>
      {:else if certificateStatus === 'expired'}
        <p class="text-amber-600">{$t('course.navItem.certificates.expired_message')}</p>
      {:else if isCourseComplete && !$canUseCertificates}
        <p>{$t('course.completion.modal.subtitle_no_certificate')}</p>
      {:else if isCourseComplete}
        <p>{$t('course.navItem.certificates.unlocked_certificate_subtitle')}</p>
      {:else}
        {#each progressLines as line (line)}
          <p>{line}</p>
        {/each}
      {/if}
    </div>
    {#if $canUseCertificates}
      <div class="flex flex-wrap items-center justify-center gap-2">
        <Button onclick={downLoadCertificate} disabled={!canDownload} loading={isLoading}>
          <DownloadIcon size={16} />
          {$t('course.navItem.certificates.download_certificate')}
        </Button>
        <Button variant="outline" onclick={downloadCertificateImage} disabled={!canDownload} loading={isPngLoading}>
          <ImageIcon size={16} />
          {$t('course.navItem.certificates.download_image')}
        </Button>
        {#if isCourseComplete}
          <PluginActionRenderer
            target="certificate.actions"
            context={certificateActionContext}
            resource={courseId ? { type: 'certificate', id: courseId } : undefined}
          />
        {/if}
      </div>
    {/if}
  </Empty>
</div>
