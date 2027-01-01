<script lang="ts">
  import { onDestroy } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import * as Alert from '@cio/ui/base/alert';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import { Progress } from '@cio/ui/base/progress';
  import * as FileDropZone from '@cio/ui/custom/file-drop-zone';
  import { formatFileSize } from '@cio/ui/custom/attachment-list';
  import UploadIcon from '@lucide/svelte/icons/upload';
  import CheckIcon from '@lucide/svelte/icons/check';
  import { resolve } from '$app/paths';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath, hasPublicApiAccess, isOrgAdmin } from '$lib/utils/store/org';
  import { migrationApi } from '../api/migration.svelte';
  import MigrationIssueList from '../components/migration-issue-list.svelte';
  import type { MigrationDetail, MigrationPlanCourse, StudentCsvErrorCode } from '../utils/types';
  import {
    getLaunchCourseErrors,
    getPlanLosses,
    isCourseAlreadyImported,
    parseMigrationPlan
  } from '../utils/migration-data';
  import { pollMigration } from '../utils/poll-migration';
  import { parseMigrationStudentsCsv } from '../utils/student-csv';

  type Step = 'source' | 'analyzing' | 'plan' | 'running' | 'report' | 'launch' | 'launch-report';
  type SourceFormat = 'moodle' | 'common-cartridge';
  type MigrationCourseResult = {
    sourceId: string;
    title: string;
    status: string;
    error?: string;
    warnings: string[];
    failedItemCount: number;
  };
  type LaunchFailure = { email: string; courseSourceId: string; reason: string };

  const MAX_MIGRATION_FILE_BYTES = 500 * 1024 * 1024;
  const MAX_STUDENT_CSV_BYTES = 5 * 1024 * 1024;
  const SOURCE_FORMAT_LABELS: Record<SourceFormat, string> = {
    moodle: 'migration.source.moodle',
    'common-cartridge': 'migration.source.common_cartridge'
  };
  const CSV_ERROR_TRANSLATIONS: Record<StudentCsvErrorCode, string> = {
    file_too_large: 'migration.csv.errors.file_too_large',
    invalid_csv: 'migration.csv.errors.invalid_csv',
    missing_columns: 'migration.csv.errors.missing_columns',
    empty_csv: 'migration.csv.errors.empty_csv',
    too_many_rows: 'migration.csv.errors.too_many_rows',
    too_many_students: 'migration.csv.errors.too_many_students',
    invalid_email: 'migration.csv.errors.invalid_email',
    missing_fields: 'migration.csv.errors.missing_fields',
    unknown_course: 'migration.csv.errors.unknown_course',
    ambiguous_course: 'migration.csv.errors.ambiguous_course',
    conflicting_name: 'migration.csv.errors.conflicting_name'
  };

  let step = $state<Step>('source');
  let sourceFormat = $state<SourceFormat>('moodle');
  let sourceFile = $state<File | null>(null);
  let studentCsvFile = $state<File | null>(null);
  let migration = $state<MigrationDetail | null>(null);
  let uploadProgress = $state(0);
  let isSubmitting = $state(false);
  let isStagingStudents = $state(false);
  let isCancelling = $state(false);
  let isLaunching = $state(false);
  let errorMessage = $state('');
  let sendEmail = $state(false);
  let sendWebhooks = $state(true);
  let publishCourses = $state(true);
  let studentsStaged = $state(false);
  let selectedCourseIds = new SvelteSet<string>();
  let pollController: AbortController | null = null;

  const canAccess = $derived($isOrgAdmin === true && $hasPublicApiAccess);
  const sourceAccept = $derived(sourceFormat === 'moodle' ? '.mbz' : '.imscc');
  const plan = $derived(parseMigrationPlan(migration?.plan));
  const planCourses = $derived(plan?.courses ?? []);
  const hasNothingToImport = $derived(
    planCourses.length > 0 && planCourses.every(isCourseAlreadyImported) && plan?.students.staged === 0
  );
  const courseResults = $derived(getCourseResults(migration));
  const committedCourses = $derived(courseResults.filter((course) => course.status === 'committed'));
  const planLosses = $derived(plan ? getPlanLosses(plan) : []);
  const invalidStudents = $derived(
    (plan?.students.invalid ?? []).map(({ label, reason }) => ({ label, reason: invalidStudentReason(reason) }))
  );
  const launchFailures = $derived(getLaunchFailures(migration).map(({ email, reason }) => ({ label: email, reason })));
  const courseTitles = $derived(new Map(courseResults.map((course) => [course.sourceId, course.title])));
  const launchCourseErrors = $derived(getLaunchCourseErrors(migration?.launch, courseTitles));
  const canRetryLaunch = $derived(migration?.launchStatus === 'FAILED' || migration?.launchStatus === 'PARTIAL');
  const activeStep = $derived(
    step === 'source' || step === 'analyzing'
      ? 0
      : step === 'plan'
        ? 1
        : step === 'running' || step === 'report'
          ? 2
          : 3
  );
  const progressLabel = $derived(migration ? statusLabel(migration.status) : $t('migration.status.analyzing'));

  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
  }

  function getCourseResults(detail: MigrationDetail | null): MigrationCourseResult[] {
    if (!detail || !isRecord(detail.report) || !Array.isArray(detail.report.courses)) return [];

    return detail.report.courses.flatMap((course) => {
      if (!isRecord(course) || typeof course.sourceId !== 'string' || typeof course.status !== 'string') return [];

      return [
        {
          sourceId: course.sourceId,
          title: typeof course.title === 'string' ? course.title : course.sourceId,
          status: course.status,
          warnings: Array.isArray(course.warnings)
            ? course.warnings.filter((warning): warning is string => typeof warning === 'string')
            : [],
          failedItemCount: Array.isArray(course.failedItems) ? course.failedItems.length : 0,
          ...(isRecord(course.error) && typeof course.error.message === 'string' ? { error: course.error.message } : {})
        }
      ];
    });
  }

  function getLaunchFailures(detail: MigrationDetail | null): LaunchFailure[] {
    if (!detail || !isRecord(detail.launch) || !Array.isArray(detail.launch.failedStudents)) return [];

    return detail.launch.failedStudents.flatMap((failure) => {
      if (
        !isRecord(failure) ||
        typeof failure.email !== 'string' ||
        typeof failure.courseSourceId !== 'string' ||
        typeof failure.reason !== 'string'
      ) {
        return [];
      }

      return [{ email: failure.email, courseSourceId: failure.courseSourceId, reason: failure.reason }];
    });
  }

  function invalidStudentReason(reason: string) {
    if (reason === 'STAFF_EMAIL') return $t('migration.plan.student_is_staff');
    if (reason === 'ARCHIVED_MEMBER') return $t('migration.plan.student_is_archived');

    return reason;
  }

  function planActionLabel(course: MigrationPlanCourse) {
    if (isCourseAlreadyImported(course)) return 'migration.plan.already_imported';

    return course.action === 'create' ? 'migration.plan.actions.create' : 'migration.plan.actions.update';
  }

  function statusLabel(status: string) {
    const labels: Record<string, string> = {
      ANALYZING: 'migration.status.analyzing',
      ANALYZED: 'migration.status.analyzed',
      QUEUED: 'migration.status.queued',
      RUNNING: 'migration.status.running',
      SUCCEEDED: 'migration.status.succeeded',
      PARTIAL: 'migration.status.partial',
      FAILED: 'migration.status.failed',
      CANCELLED: 'migration.status.cancelled'
    };

    return t.get(labels[status] ?? 'migration.status.running');
  }

  function isRecordMessage(value: unknown): string | null {
    if (!isRecord(value) || typeof value.message !== 'string') return null;

    return value.message;
  }

  function cancelPolling() {
    pollController?.abort();
    pollController = null;
  }

  function createPollController() {
    cancelPolling();
    pollController = new AbortController();

    return pollController;
  }

  function wait(milliseconds: number, signal: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
      if (signal.aborted) {
        reject(new DOMException('Aborted', 'AbortError'));
        return;
      }

      const timeout = setTimeout(() => {
        signal.removeEventListener('abort', abort);
        resolve();
      }, milliseconds);
      const abort = () => {
        clearTimeout(timeout);
        signal.removeEventListener('abort', abort);
        reject(new DOMException('Aborted', 'AbortError'));
      };
      signal.addEventListener('abort', abort, { once: true });
    });
  }

  async function pollUntilFinished(migrationId: string, signal: AbortSignal) {
    return pollMigration({
      read: () => migrationApi.getMigration(migrationId, signal),
      isUnfinished: (detail) => ['ANALYZING', 'QUEUED', 'RUNNING'].includes(detail.status),
      onProgress: (detail) => (migration = detail),
      wait: (milliseconds) => wait(milliseconds, signal)
    });
  }

  async function handleSourceUpload(files: File[]) {
    sourceFile = files[0] ?? null;
    errorMessage = '';
  }

  async function handleStudentCsvUpload(files: File[]) {
    studentCsvFile = files[0] ?? null;
    errorMessage = '';
  }

  function handleFileRejected({ reason }: { reason: string }) {
    errorMessage =
      reason === 'Maximum file size exceeded'
        ? t.get('migration.errors.file_too_large')
        : reason === 'File type not allowed'
          ? t.get('migration.errors.file_type')
          : t.get('migration.errors.one_file_at_a_time');
  }

  async function handleAnalyze() {
    if (!sourceFile || !canAccess) return;

    const controller = createPollController();
    isSubmitting = true;
    errorMessage = '';
    uploadProgress = 0;
    step = 'analyzing';

    try {
      const upload = await migrationApi.createUpload(sourceFile);
      if (!upload) {
        errorMessage = migrationApi.error || t.get('migration.errors.upload_failed');
        step = 'source';
        return;
      }

      await migrationApi.uploadFile(
        upload.uploadUrl,
        sourceFile,
        (progress) => (uploadProgress = progress),
        controller.signal
      );
      uploadProgress = 100;
      const created = await migrationApi.createMigration(upload.uploadId);
      if (!created || !('migrationId' in created)) {
        errorMessage = migrationApi.error || t.get('migration.errors.analysis_failed');
        step = 'source';
        return;
      }

      const result = await pollUntilFinished(created.migrationId, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) {
        errorMessage = migrationApi.error || t.get('migration.errors.analysis_failed');
        step = 'source';
        return;
      }

      migration = result;
      if (result.status === 'ANALYZED') {
        step = 'plan';
      } else {
        errorMessage = isRecordMessage(result.error) || t.get('migration.errors.analysis_failed');
        step = 'source';
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error('handleAnalyze error:', error);
      errorMessage = t.get('migration.errors.upload_failed');
      step = 'source';
    } finally {
      isSubmitting = false;
    }
  }

  async function handleStageStudents() {
    const currentMigration = migration;
    const currentPlan = plan;
    if (!studentCsvFile || !currentMigration || !currentPlan || !canAccess) return;

    isStagingStudents = true;
    errorMessage = '';

    try {
      const parsed = await parseMigrationStudentsCsv(studentCsvFile, currentPlan.courses);
      if (!parsed.success) {
        const message = t.get(CSV_ERROR_TRANSLATIONS[parsed.code]);
        errorMessage = parsed.row ? t.get('migration.csv.errors.row', { row: parsed.row, error: message }) : message;
        return;
      }

      const result = await migrationApi.addStudents(currentMigration.id, parsed.students);
      if (!result) {
        errorMessage = migrationApi.error || t.get('migration.errors.students_failed');
        return;
      }

      migration = result;
      studentsStaged = true;
      studentCsvFile = null;
    } catch (error) {
      console.error('handleStageStudents error:', error);
      errorMessage = t.get('migration.errors.students_failed');
    } finally {
      isStagingStudents = false;
    }
  }

  async function handleStartRun() {
    if (!migration || !canAccess) return;

    isSubmitting = true;
    errorMessage = '';
    const controller = createPollController();

    try {
      const started = await migrationApi.startMigration(migration.id);
      if (!started) {
        errorMessage = migrationApi.error || t.get('migration.errors.start_failed');
        return;
      }

      migration = started;
      step = 'running';
      const result = await pollUntilFinished(migration.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) {
        errorMessage = migrationApi.error || t.get('migration.errors.run_failed');
        step = 'report';
        return;
      }

      migration = result;
      step = 'report';
      if (result.status === 'FAILED') {
        errorMessage = isRecordMessage(result.error) || t.get('migration.errors.run_failed');
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error('handleStartRun error:', error);
      errorMessage = t.get('migration.errors.run_failed');
    } finally {
      isSubmitting = false;
    }
  }

  /** Nothing new is written, but a course can only be launched from a finished run. */
  async function handleReviewLaunch() {
    await handleStartRun();
    if (step === 'report' && migration?.status === 'SUCCEEDED' && committedCourses.length > 0) openLaunchStep();
  }

  async function handleCancelRun() {
    if (!migration || !canAccess) return;

    isCancelling = true;
    errorMessage = '';
    const controller = createPollController();

    try {
      const cancelled = await migrationApi.cancelMigration(migration.id);
      if (!cancelled) {
        errorMessage = migrationApi.error || t.get('migration.errors.cancel_failed');
        return;
      }

      migration = cancelled;
      const result = await pollUntilFinished(migration.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) {
        errorMessage = migrationApi.error || t.get('migration.errors.cancel_failed');
        return;
      }

      migration = result;
      step = 'report';
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error('handleCancelRun error:', error);
      errorMessage = t.get('migration.errors.cancel_failed');
    } finally {
      isCancelling = false;
    }
  }

  function openLaunchStep() {
    selectedCourseIds.clear();
    committedCourses.forEach((course) => selectedCourseIds.add(course.sourceId));
    step = 'launch';
    errorMessage = '';
  }

  function toggleCourse(courseId: string, checked: boolean) {
    if (checked) selectedCourseIds.add(courseId);
    else selectedCourseIds.delete(courseId);
  }

  async function handleLaunch() {
    if (!migration || selectedCourseIds.size === 0 || !canAccess) return;

    isLaunching = true;
    errorMessage = '';
    const controller = createPollController();

    try {
      const queued = await migrationApi.launchMigration(migration.id, {
        courseSourceIds: [...selectedCourseIds],
        publish: publishCourses,
        sendEmail,
        sendWebhooks
      });
      if (!queued) {
        errorMessage = migrationApi.error || t.get('migration.errors.launch_failed');
        return;
      }

      migration = queued;
      const result = await pollUntilLaunchFinished(migration.id, controller.signal);
      if (controller.signal.aborted) return;
      if (!result) {
        errorMessage = migrationApi.error || t.get('migration.errors.launch_failed');
        step = 'launch-report';
        return;
      }

      migration = result;
      step = 'launch-report';
      if (result.launchStatus === 'FAILED') {
        errorMessage = t.get('migration.errors.launch_failed');
      }
    } catch (error) {
      if (controller.signal.aborted) return;

      console.error('handleLaunch error:', error);
      errorMessage = t.get('migration.errors.launch_failed');
    } finally {
      isLaunching = false;
    }
  }

  async function pollUntilLaunchFinished(migrationId: string, signal: AbortSignal) {
    return pollMigration({
      read: () => migrationApi.getMigration(migrationId, signal),
      isUnfinished: (detail) => ['QUEUED', 'RUNNING'].includes(detail.launchStatus),
      onProgress: (detail) => (migration = detail),
      wait: (milliseconds) => wait(milliseconds, signal)
    });
  }

  function downloadCsvTemplate() {
    const template = 'email,name,course\r\nstudent@example.com,Student Name,Course title or source ID\r\n';
    const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'classroomio-migration-students.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  function startOver() {
    cancelPolling();
    step = 'source';
    sourceFile = null;
    studentCsvFile = null;
    migration = null;
    uploadProgress = 0;
    errorMessage = '';
    studentsStaged = false;
    selectedCourseIds.clear();
  }

  onDestroy(cancelPolling);
</script>

<div class="w-full">
  <div class="mb-6 flex flex-wrap items-center gap-2">
    {#each ['source', 'plan', 'import', 'launch'] as label, index}
      <div class="flex items-center gap-2">
        <Badge variant={index === activeStep ? 'default' : index < activeStep ? 'secondary' : 'outline'}>
          {index < activeStep ? '✓' : index + 1}
        </Badge>
        <span class={index === activeStep ? 'text-sm font-medium' : 'ui:text-muted-foreground text-sm'}>
          {$t(`migration.steps.${label}`)}
        </span>
        {#if index < 3}
          <span class="ui:text-muted-foreground mx-1">/</span>
        {/if}
      </div>
    {/each}
  </div>

  {#if !canAccess}
    <Alert.Callout
      variant="warning"
      title={$t('migration.access.title')}
      description={$t('migration.access.description')}
    />
  {:else if step === 'source'}
    <section class="space-y-6 rounded-lg border p-5">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.source.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{$t('migration.source.description')}</p>
      </div>

      <Field.Field>
        <Field.Label>{$t('migration.source.format_label')}</Field.Label>
        <Select.Root
          type="single"
          value={sourceFormat}
          onValueChange={(value) => {
            if (value === 'moodle' || value === 'common-cartridge') {
              sourceFormat = value;
              sourceFile = null;
            }
          }}
        >
          <Select.Trigger class="w-full">
            {$t(SOURCE_FORMAT_LABELS[sourceFormat])}
          </Select.Trigger>
          <Select.Content>
            <Select.Item value="moodle">{$t('migration.source.moodle')}</Select.Item>
            <Select.Item value="common-cartridge">{$t('migration.source.common_cartridge')}</Select.Item>
          </Select.Content>
        </Select.Root>
        <Field.Description>{$t('migration.source.format_hint')}</Field.Description>
      </Field.Field>

      <FileDropZone.Root
        accept={sourceAccept}
        maxFiles={1}
        fileCount={0}
        maxFileSize={MAX_MIGRATION_FILE_BYTES}
        onUpload={handleSourceUpload}
        onFileRejected={handleFileRejected}
      >
        <FileDropZone.Trigger
          class="ui:hover:bg-muted/40 flex w-full cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed px-6 py-10 text-center transition-colors"
        >
          <UploadIcon class="ui:text-muted-foreground size-6" />
          <span class="text-sm font-medium">{$t('migration.source.drop_file')}</span>
          <span class="ui:text-muted-foreground text-xs">
            {$t('migration.source.file_hint', { extension: sourceFormat === 'moodle' ? '.mbz' : '.imscc' })}
          </span>
        </FileDropZone.Trigger>
      </FileDropZone.Root>

      {#if sourceFile}
        <div class="ui:bg-muted/40 flex flex-wrap items-center justify-between gap-3 rounded-md p-3">
          <div class="min-w-0">
            <p class="truncate text-sm font-medium">{sourceFile.name}</p>
            <p class="ui:text-muted-foreground text-xs">{formatFileSize(sourceFile.size)}</p>
          </div>
          <Button variant="secondary" size="sm" onclick={() => (sourceFile = null)}>
            {$t('migration.source.remove_file')}
          </Button>
        </div>
      {/if}

      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}

      <div class="flex justify-end">
        <Button onclick={handleAnalyze} loading={isSubmitting} disabled={!sourceFile || isSubmitting}>
          {$t('migration.source.analyze')}
        </Button>
      </div>
    </section>
  {:else if step === 'analyzing'}
    <section class="space-y-5 rounded-lg border p-5" aria-live="polite">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.analysis.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{progressLabel}</p>
      </div>
      <Progress value={uploadProgress} max={100} />
      <p class="ui:text-muted-foreground text-sm">
        {uploadProgress < 100
          ? $t('migration.analysis.upload_progress', { progress: uploadProgress })
          : $t('migration.analysis.processing')}
      </p>
      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}
    </section>
  {:else if step === 'plan' && plan}
    <section class="space-y-6 rounded-lg border p-5">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.plan.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{$t('migration.plan.description')}</p>
      </div>

      {#if hasNothingToImport}
        <Alert.Callout
          variant="information"
          title={$t('migration.plan.already_imported_title')}
          description={$t('migration.plan.already_imported_description')}
        />
      {/if}

      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-md border p-4">
          <p class="ui:text-muted-foreground text-xs">{$t('migration.plan.courses')}</p>
          <p class="mt-1 text-2xl font-semibold">{plan.courses.length}</p>
        </div>
        <div class="rounded-md border p-4">
          <p class="ui:text-muted-foreground text-xs">{$t('migration.plan.students')}</p>
          <p class="mt-1 text-2xl font-semibold">{plan.students.staged}</p>
        </div>
        <div class="rounded-md border p-4">
          <p class="ui:text-muted-foreground text-xs">{$t('migration.plan.new_seats')}</p>
          <p class="mt-1 text-2xl font-semibold">{plan.students.newSeats}</p>
          <p class="ui:text-muted-foreground mt-1 text-xs">
            {$t('migration.plan.seats_available', {
              count:
                plan.students.seatsAvailable === null ? $t('migration.plan.unlimited') : plan.students.seatsAvailable
            })}
          </p>
        </div>
      </div>

      {#if planCourses.length}
        <div class="space-y-2">
          <h3 class="text-sm font-semibold">{$t('migration.plan.course_list')}</h3>
          {#each planCourses as course (course.sourceId)}
            <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <div class="min-w-0">
                <p class="truncate text-sm font-medium">{course.title}</p>
                <p class="ui:text-muted-foreground text-xs">
                  {#if isCourseAlreadyImported(course)}
                    {$t('migration.plan.actions.unchanged')}
                  {:else}
                    {course.counts.created}
                    {$t('migration.plan.items_created')}, {course.counts.updated}
                    {$t('migration.plan.items_updated')}
                  {/if}
                </p>
                {#if course.warnings.length > 0}
                  <p class="ui:text-muted-foreground text-xs">{course.warnings.join(' ')}</p>
                {/if}
              </div>
              <Badge variant={isCourseAlreadyImported(course) ? 'secondary' : 'outline'}
                >{$t(planActionLabel(course))}</Badge
              >
            </div>
          {/each}
        </div>
      {/if}
      {#if plan.warnings.length > 0}
        <Alert.Callout
          variant="warning"
          title={$t('migration.plan.warnings_title')}
          description={plan.warnings.join(' ')}
        />
      {/if}
      <MigrationIssueList
        title={$t('migration.plan.losses_title', { count: planLosses.length })}
        description={$t('migration.plan.losses_description')}
        issues={planLosses}
      />

      <Field.Field>
        <Field.Label>{$t('migration.csv.heading')}</Field.Label>
        <p class="ui:text-muted-foreground text-sm">{$t('migration.csv.description')}</p>
        <FileDropZone.Root
          accept=".csv,text/csv"
          maxFiles={1}
          fileCount={0}
          maxFileSize={MAX_STUDENT_CSV_BYTES}
          onUpload={handleStudentCsvUpload}
          onFileRejected={handleFileRejected}
        >
          <FileDropZone.Trigger
            class="ui:hover:bg-muted/40 flex w-full cursor-pointer flex-col items-center gap-2 rounded-md border border-dashed px-6 py-8 text-center transition-colors"
          >
            <UploadIcon class="ui:text-muted-foreground size-5" />
            <span class="text-sm font-medium">{$t('migration.csv.drop_file')}</span>
            <span class="ui:text-muted-foreground text-xs">{$t('migration.csv.file_hint')}</span>
          </FileDropZone.Trigger>
        </FileDropZone.Root>
        {#if studentCsvFile}
          <p class="text-sm">{studentCsvFile.name}</p>
        {/if}
        <div class="flex flex-wrap gap-3">
          <Button variant="link" class="h-auto p-0" onclick={downloadCsvTemplate}>
            {$t('migration.csv.download_template')}
          </Button>
          {#if studentCsvFile}
            <Button
              variant="secondary"
              size="sm"
              onclick={handleStageStudents}
              loading={isStagingStudents}
              disabled={isStagingStudents}
            >
              {$t('migration.csv.add_students')}
            </Button>
          {/if}
          {#if studentsStaged}
            <Badge variant="secondary">{$t('migration.csv.students_added')}</Badge>
          {/if}
        </div>
      </Field.Field>

      <MigrationIssueList
        title={$t('migration.plan.invalid_students_title', { count: invalidStudents.length })}
        description={$t('migration.plan.invalid_students_description')}
        issues={invalidStudents}
      />

      {#if plan.students.newSeats > 0}
        <Alert.Callout
          variant="warning"
          title={$t('migration.plan.seats_warning_title')}
          description={$t('migration.plan.seats_warning_description', { count: plan.students.newSeats })}
        />
      {/if}

      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}

      <div class="flex flex-wrap justify-between gap-3">
        <Button variant="outline" onclick={startOver}>{$t('migration.common.start_over')}</Button>
        {#if hasNothingToImport}
          <div class="flex flex-wrap gap-3">
            <Button variant="secondary" onclick={handleReviewLaunch} loading={isSubmitting} disabled={isSubmitting}>
              {$t('migration.report.continue_to_launch')}
            </Button>
            <Button href={resolve(`${$currentOrgPath}/courses`, {})}>{$t('migration.back_to_courses')}</Button>
          </div>
        {:else}
          <Button onclick={handleStartRun} loading={isSubmitting} disabled={isSubmitting}>
            {$t('migration.plan.start_import')}
          </Button>
        {/if}
      </div>
    </section>
  {:else if step === 'running'}
    <section class="space-y-5 rounded-lg border p-5" aria-live="polite">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.run.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{progressLabel}</p>
      </div>
      <Progress value={migration?.status === 'RUNNING' ? 65 : 25} max={100} />
      <p class="ui:text-muted-foreground text-sm">{$t('migration.run.description')}</p>
      {#if migration?.status === 'QUEUED' || migration?.status === 'RUNNING'}
        <Button variant="outline" onclick={handleCancelRun} loading={isCancelling} disabled={isCancelling}>
          {$t('migration.run.cancel')}
        </Button>
      {/if}
    </section>
  {:else if step === 'plan'}
    <Alert.Callout
      variant="destructive"
      title={$t('migration.errors.heading')}
      description={$t('migration.errors.plan_unavailable')}
    />
  {:else if step === 'report'}
    <section class="space-y-6 rounded-lg border p-5">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.report.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{statusLabel(migration?.status ?? 'FAILED')}</p>
      </div>

      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}

      <div class="space-y-2">
        {#each courseResults as course (course.sourceId)}
          <div class="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
            <div class="min-w-0">
              <p class="truncate text-sm font-medium">{course.title}</p>
              {#if course.error}
                <p class="ui:text-destructive text-xs">{course.error}</p>
              {/if}
              {#if course.failedItemCount > 0}
                <p class="ui:text-destructive text-xs">
                  {$t('migration.report.failed_items', { count: course.failedItemCount })}
                </p>
              {/if}
              {#if course.warnings.length > 0}
                <p class="ui:text-muted-foreground text-xs">{course.warnings.join(' ')}</p>
              {/if}
            </div>
            <Badge variant={course.status === 'committed' ? 'secondary' : 'destructive'}>
              {$t(`migration.report.course_status.${course.status}`)}
            </Badge>
          </div>
        {/each}
      </div>

      {#if committedCourses.length > 0}
        <div class="flex flex-wrap justify-between gap-3">
          <Button variant="outline" onclick={startOver}>{$t('migration.common.start_over')}</Button>
          <Button onclick={openLaunchStep}>{$t('migration.report.continue_to_launch')}</Button>
        </div>
      {:else}
        <Button variant="outline" onclick={startOver}>{$t('migration.common.start_over')}</Button>
      {/if}
    </section>
  {:else if step === 'launch'}
    <section class="space-y-6 rounded-lg border p-5">
      <div>
        <h2 class="text-lg font-semibold">{$t('migration.launch.heading')}</h2>
        <p class="ui:text-muted-foreground mt-1 text-sm">{$t('migration.launch.description')}</p>
      </div>

      <Field.Group>
        <Field.Set>
          <Field.Legend>{$t('migration.launch.courses_heading')}</Field.Legend>
          {#each committedCourses as course (course.sourceId)}
            <Field.Field orientation="horizontal">
              <Checkbox
                checked={selectedCourseIds.has(course.sourceId)}
                onCheckedChange={(checked) => toggleCourse(course.sourceId, checked === true)}
                aria-label={course.title}
              />
              <Field.Label>{course.title}</Field.Label>
            </Field.Field>
          {/each}
        </Field.Set>
        <Field.Separator />
        <Field.Set>
          <Field.Legend>{$t('migration.launch.options_heading')}</Field.Legend>
          <Field.Field orientation="horizontal">
            <Checkbox checked={publishCourses} onCheckedChange={(checked) => (publishCourses = checked === true)} />
            <Field.Label>{$t('migration.launch.publish_courses')}</Field.Label>
          </Field.Field>
          <Field.Field orientation="horizontal">
            <Checkbox checked={sendEmail} onCheckedChange={(checked) => (sendEmail = checked === true)} />
            <Field.Label>{$t('migration.launch.send_email')}</Field.Label>
          </Field.Field>
          <Field.Field orientation="horizontal">
            <Checkbox checked={sendWebhooks} onCheckedChange={(checked) => (sendWebhooks = checked === true)} />
            <Field.Label>{$t('migration.launch.send_webhooks')}</Field.Label>
          </Field.Field>
        </Field.Set>
      </Field.Group>

      <Alert.Callout
        variant="warning"
        title={$t('migration.launch.webhook_warning_title')}
        description={$t('migration.launch.webhook_warning_description')}
      />

      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}

      <div class="flex flex-wrap justify-between gap-3">
        <Button variant="outline" onclick={() => (step = 'report')}>{$t('migration.common.back')}</Button>
        <Button onclick={handleLaunch} loading={isLaunching} disabled={isLaunching || selectedCourseIds.size === 0}>
          {$t('migration.launch.confirm')}
        </Button>
      </div>
    </section>
  {:else}
    <section class="space-y-6 rounded-lg border p-5">
      <div class="flex items-center gap-2">
        <CheckIcon class="ui:text-primary size-5" />
        <h2 class="text-lg font-semibold">{$t('migration.launch.report_heading')}</h2>
      </div>
      <p class="ui:text-muted-foreground text-sm">
        {$t(`migration.launch.status.${migration?.launchStatus?.toLowerCase() ?? 'failed'}`)}
      </p>
      <MigrationIssueList
        title={$t('migration.launch.course_errors_title', { count: launchCourseErrors.length })}
        description={$t('migration.launch.course_errors_description')}
        issues={launchCourseErrors}
      />
      <MigrationIssueList
        title={$t('migration.launch.failures_title', { count: launchFailures.length })}
        description={$t('migration.launch.failures_description')}
        issues={launchFailures}
      />
      {#if errorMessage}
        <Alert.Callout variant="destructive" title={$t('migration.errors.heading')} description={errorMessage} />
      {/if}
      <div class="flex flex-wrap justify-between gap-3">
        <Button variant="outline" onclick={startOver}>{$t('migration.common.start_over')}</Button>
        {#if canRetryLaunch}
          <Button onclick={openLaunchStep}>{$t('migration.launch.retry')}</Button>
        {/if}
      </div>
    </section>
  {/if}
</div>
