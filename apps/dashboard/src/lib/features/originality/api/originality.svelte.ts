import { SvelteMap } from 'svelte/reactivity';
import { BaseApiWithErrors, classroomio } from '$lib/utils/services/api';
import { hasErrorCode, type NormalizedApiError } from '$lib/utils/services/api/errors';
import { mapZodErrorsToTranslations } from '$lib/utils/validation';
import { snackbar } from '$features/ui/snackbar/store';
import { ErrorCodes } from '@cio/utils/constants';
import {
  ZIntegrityExerciseSettingsUpdate,
  ZIntegrityOrgSettingsUpdate,
  ZIntegrityReviewUpdate,
  type TIntegrityExerciseSettingsUpdate,
  type TIntegrityOrgSettingsUpdate,
  type TIntegrityReviewUpdate
} from '@cio/utils/validation/integrity';

import type {
  ExerciseOriginalityClusters,
  ExerciseOriginalityOverview,
  ExerciseOriginalitySettings,
  GetExerciseOriginalityClustersRequest,
  GetExerciseOriginalityRequest,
  GetExerciseWritingProcessRequest,
  GetExerciseOriginalitySettingsRequest,
  GetOrgOriginalityRequest,
  GetOriginalitySourceRequest,
  GetStudentOriginalityRequest,
  GetSubmissionOriginalityRequest,
  OrgOriginalityData,
  OriginalityReport,
  OriginalitySourceDocument,
  RecheckExerciseOriginalityRequest,
  RecheckSubmissionOriginalityRequest,
  ReviewSubmissionOriginalityRequest,
  StudentOriginalityReport,
  UpdateExerciseOriginalitySettingsRequest,
  UpdateOrgOriginalityRequest
} from '../utils/types';
import { isCheckInFlight } from '../utils/report-utils';

const POLL_INTERVAL_MS = 3_000;
const POLL_MAX_ATTEMPTS = 60;
const POLL_UNQUEUED_GRACE_ATTEMPTS = 3;

export type OriginalitySourceFailure = 'forbidden' | 'removed' | 'failed';

function notifyWriteError(error: NormalizedApiError) {
  if (hasErrorCode(error, ErrorCodes.UPGRADE_REQUIRED)) {
    snackbar.error('originality.snackbar.upgrade_required');
    return;
  }
  if (hasErrorCode(error, ErrorCodes.INTEGRITY_RECHECK_RATE_LIMITED)) {
    snackbar.error('originality.snackbar.recheck_rate_limited');
    return;
  }
  if (hasErrorCode(error, ErrorCodes.INTEGRITY_CHECK_IN_PROGRESS)) {
    snackbar.error('originality.snackbar.check_in_progress');
    return;
  }
  if (hasErrorCode(error, ErrorCodes.INTEGRITY_DISABLED)) {
    snackbar.error('originality.snackbar.disabled');
    return;
  }
  if (hasErrorCode(error, ErrorCodes.INTEGRITY_ENGINE_NOT_CONFIGURED)) {
    snackbar.error('originality.snackbar.engine_not_configured');
    return;
  }

  snackbar.error('originality.snackbar.generic_error');
}

/**
 * Originality (similarity) settings, reports and review actions for the dashboard.
 */
class OriginalityApi extends BaseApiWithErrors {
  orgSettings = $state<OrgOriginalityData | null>(null);
  orgSettingsLoading = $state(false);
  saving = $state(false);

  report = $state<OriginalityReport | null>(null);
  reportSubmissionId = $state<string | null>(null);
  reportLoading = $state(false);
  rechecking = $state(false);
  reviewing = $state(false);

  sources = new SvelteMap<string, OriginalitySourceDocument>();
  sourceFailures = new SvelteMap<string, OriginalitySourceFailure>();
  sourceLoadingId = $state<string | null>(null);

  overview = $state<ExerciseOriginalityOverview | null>(null);
  overviewExerciseId = $state<string | null>(null);
  overviewLoading = $state(false);
  exerciseRechecking = $state(false);

  clusters = $state<ExerciseOriginalityClusters | null>(null);
  clustersExerciseId = $state<string | null>(null);
  clustersLoading = $state(false);

  writingProcessByExerciseId = new SvelteMap<string, boolean>();

  exerciseSettings = $state<ExerciseOriginalitySettings | null>(null);
  exerciseSettingsId = $state<string | null>(null);

  studentReports = new SvelteMap<string, StudentOriginalityReport>();

  private pollToken = 0;
  private overviewPollToken = 0;
  private studentPollToken = 0;

  async fetchOrgSettings() {
    this.orgSettingsLoading = true;

    try {
      await this.execute<GetOrgOriginalityRequest>({
        requestFn: () => classroomio.organization.originality.$get(),
        logContext: 'fetching originality settings',
        onSuccess: (response) => {
          this.orgSettings = response.data;
        },
        onError: () => {
          snackbar.error('originality.snackbar.load_error');
        }
      });
    } finally {
      this.orgSettingsLoading = false;
    }
  }

  async updateOrgSettings(values: TIntegrityOrgSettingsUpdate) {
    const result = ZIntegrityOrgSettingsUpdate.safeParse(values);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error);
      return false;
    }

    this.saving = true;

    try {
      await this.execute<UpdateOrgOriginalityRequest>({
        requestFn: () => classroomio.organization.originality.$put({ json: result.data }),
        logContext: 'updating originality settings',
        onSuccess: (response) => {
          this.orgSettings = response.data;
          this.errors = {};
          snackbar.success('originality.snackbar.settings_saved');
        },
        onError: (error) => notifyWriteError(error)
      });

      return this.success;
    } finally {
      this.saving = false;
    }
  }

  async fetchReport(courseId: string, submissionId: string, options: { silent?: boolean } = {}) {
    if (this.reportSubmissionId !== submissionId) {
      this.report = null;
      this.sources.clear();
      this.sourceFailures.clear();
    }

    this.reportSubmissionId = submissionId;
    if (!options.silent) this.reportLoading = true;

    try {
      await this.execute<GetSubmissionOriginalityRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].submission[':submissionId'].originality.$get({
            param: { courseId, submissionId }
          }),
        logContext: 'fetching originality report',
        onSuccess: (response) => {
          if (this.reportSubmissionId !== submissionId) return;

          this.report = response.data;
        },
        onError: () => {
          if (!options.silent) snackbar.error('originality.snackbar.load_error');
        }
      });
    } finally {
      if (!options.silent) this.reportLoading = false;
    }
  }

  async fetchSource(courseId: string, submissionId: string, matchId: string) {
    if (this.sources.has(matchId) || this.sourceFailures.has(matchId) || this.sourceLoadingId === matchId) return;

    this.sourceLoadingId = matchId;

    try {
      await this.execute<GetOriginalitySourceRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].submission[':submissionId'].originality.sources[':matchId'].$get({
            param: { courseId, submissionId, matchId }
          }),
        logContext: 'fetching matched source',
        onSuccess: (response) => {
          this.sources.set(matchId, response.data);
        },
        onError: (error) => {
          if (hasErrorCode(error, ErrorCodes.INTEGRITY_SOURCE_FORBIDDEN)) {
            this.sourceFailures.set(matchId, 'forbidden');
            return;
          }
          if (hasErrorCode(error, ErrorCodes.INTEGRITY_SOURCE_NOT_FOUND)) {
            this.sourceFailures.set(matchId, 'removed');
            return;
          }

          this.sourceFailures.set(matchId, 'failed');
        }
      });
    } finally {
      if (this.sourceLoadingId === matchId) this.sourceLoadingId = null;
    }
  }

  async recheckSubmission(courseId: string, submissionId: string) {
    this.rechecking = true;

    try {
      await this.execute<RecheckSubmissionOriginalityRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].submission[':submissionId'].originality.checks.$post({
            param: { courseId, submissionId }
          }),
        logContext: 'queueing originality recheck',
        onSuccess: () => {
          snackbar.success('originality.snackbar.recheck_queued');
        },
        onError: (error) => notifyWriteError(error)
      });
    } finally {
      this.rechecking = false;
    }

    if (!this.success) return;

    await this.fetchReport(courseId, submissionId, { silent: true });
    void this.pollReportUntilSettled(courseId, submissionId);
  }

  /**
   * Re-reads the open report every few seconds while its check is queued or running.
   */
  async pollReportUntilSettled(courseId: string, submissionId: string) {
    const token = ++this.pollToken;

    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
      const status = this.report?.check?.status;
      if (!status || !isCheckInFlight(status)) return;

      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (token !== this.pollToken || this.reportSubmissionId !== submissionId) return;

      await this.fetchReport(courseId, submissionId, { silent: true });
    }
  }

  stopPolling() {
    this.pollToken++;
  }

  async review(courseId: string, submissionId: string, review: TIntegrityReviewUpdate) {
    const result = ZIntegrityReviewUpdate.safeParse(review);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error);
      return false;
    }

    this.reviewing = true;

    try {
      await this.execute<ReviewSubmissionOriginalityRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].submission[':submissionId'].originality.$patch({
            param: { courseId, submissionId },
            json: result.data
          }),
        logContext: 'saving originality review',
        onSuccess: (response) => {
          const check = this.report?.check;
          if (check && this.reportSubmissionId === submissionId) {
            check.reviewStatus = response.data.reviewStatus;
            check.reviewNote = response.data.reviewNote;
            check.reviewedBy = response.data.reviewedBy;
            check.reviewedAt = response.data.reviewedAt;
          }

          snackbar.success('originality.snackbar.review_saved');
        },
        onError: (error) => notifyWriteError(error)
      });
      return this.success;
    } finally {
      this.reviewing = false;
    }
  }

  async fetchOverview(courseId: string, exerciseId: string, options: { silent?: boolean } = {}) {
    if (this.overviewExerciseId !== exerciseId) this.overview = null;

    this.overviewExerciseId = exerciseId;
    if (!options.silent) this.overviewLoading = true;

    try {
      await this.execute<GetExerciseOriginalityRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].exercise[':exerciseId'].originality.$get({
            param: { courseId, exerciseId }
          }),
        logContext: 'fetching exercise originality overview',
        onSuccess: (response) => {
          if (this.overviewExerciseId !== exerciseId) return;

          this.overview = response.data;
        }
      });
    } finally {
      if (!options.silent) this.overviewLoading = false;
    }
  }

  /**
   * Re-reads the exercise overview every few seconds while any of its checks is queued or running.
   * With `awaitQueued`, it also keeps polling for a few attempts before the queued checks appear.
   */
  async pollOverviewUntilSettled(courseId: string, exerciseId: string, options: { awaitQueued?: boolean } = {}) {
    const token = ++this.overviewPollToken;

    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
      const hasCheckInFlight = this.overview?.submissions.some((row) => row.status && isCheckInFlight(row.status));
      const isAwaitingQueue = options.awaitQueued && attempt < POLL_UNQUEUED_GRACE_ATTEMPTS;
      if (!hasCheckInFlight && !isAwaitingQueue) return;

      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (token !== this.overviewPollToken || this.overviewExerciseId !== exerciseId) return;

      await this.fetchOverview(courseId, exerciseId, { silent: true });
    }
  }

  stopOverviewPolling() {
    this.overviewPollToken++;
  }

  async recheckExercise(courseId: string, exerciseId: string) {
    this.exerciseRechecking = true;

    try {
      await this.execute<RecheckExerciseOriginalityRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].exercise[':exerciseId'].originality.checks.$post({
            param: { courseId, exerciseId }
          }),
        logContext: 'queueing exercise originality recheck',
        onSuccess: () => {
          snackbar.success('originality.snackbar.exercise_recheck_queued');
        },
        onError: (error) => notifyWriteError(error)
      });
    } finally {
      this.exerciseRechecking = false;
    }

    if (!this.success) return;

    void this.pollOverviewUntilSettled(courseId, exerciseId, { awaitQueued: true });
  }

  async fetchClusters(courseId: string, exerciseId: string) {
    if (this.clustersExerciseId !== exerciseId) this.clusters = null;

    this.clustersExerciseId = exerciseId;
    this.clustersLoading = true;

    try {
      await this.execute<GetExerciseOriginalityClustersRequest>({
        requestFn: () =>
          classroomio.course[':courseId'].exercise[':exerciseId'].originality.clusters.$get({
            param: { courseId, exerciseId }
          }),
        logContext: 'fetching exercise originality clusters',
        onSuccess: (response) => {
          if (this.clustersExerciseId !== exerciseId) return;

          this.clusters = response.data;
        }
      });
    } finally {
      this.clustersLoading = false;
    }
  }

  /**
   * Whether the exercise records writing-process evidence. Stays unknown (and recording off) when the
   * request fails.
   */
  async fetchWritingProcessStatus(courseId: string, exerciseId: string) {
    if (this.writingProcessByExerciseId.has(exerciseId)) return;

    await this.execute<GetExerciseWritingProcessRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].exercise[':exerciseId'].originality['writing-process'].$get({
          param: { courseId, exerciseId }
        }),
      logContext: 'fetching writing process status',
      onSuccess: (response) => {
        this.writingProcessByExerciseId.set(exerciseId, response.data.enabled);
      }
    });
  }

  async fetchExerciseSettings(courseId: string, exerciseId: string) {
    if (this.exerciseSettingsId !== exerciseId) this.exerciseSettings = null;

    this.exerciseSettingsId = exerciseId;

    await this.execute<GetExerciseOriginalitySettingsRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].exercise[':exerciseId'].originality.settings.$get({
          param: { courseId, exerciseId }
        }),
      logContext: 'fetching exercise originality settings',
      onSuccess: (response) => {
        if (this.exerciseSettingsId !== exerciseId) return;

        this.exerciseSettings = response.data;
      }
    });
  }

  async updateExerciseSettings(courseId: string, exerciseId: string, values: TIntegrityExerciseSettingsUpdate) {
    const result = ZIntegrityExerciseSettingsUpdate.safeParse(values);
    if (!result.success) {
      this.errors = mapZodErrorsToTranslations(result.error);
      return false;
    }

    await this.execute<UpdateExerciseOriginalitySettingsRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].exercise[':exerciseId'].originality.settings.$put({
          param: { courseId, exerciseId },
          json: result.data
        }),
      logContext: 'updating exercise originality settings',
      onSuccess: (response) => {
        this.exerciseSettings = response.data;
        this.exerciseSettingsId = exerciseId;
      },
      onError: (error) => notifyWriteError(error)
    });

    return this.success;
  }

  async fetchStudentReport(courseId: string, exerciseId: string, submissionId: string) {
    await this.execute<GetStudentOriginalityRequest>({
      requestFn: () =>
        classroomio.course[':courseId'].exercise[':exerciseId'].submission[':submissionId'].originality.$get({
          param: { courseId, exerciseId, submissionId }
        }),
      logContext: 'fetching your originality report',
      onSuccess: (response) => {
        this.studentReports.set(submissionId, response.data);
      }
    });
  }

  /**
   * Re-reads a student's own report every few seconds until its check is no longer queued or running.
   * A visible report with no check yet is polled for a few attempts, since checks are queued after submission.
   */
  async pollStudentReportUntilSettled(courseId: string, exerciseId: string, submissionId: string) {
    const token = ++this.studentPollToken;

    for (let attempt = 0; attempt < POLL_MAX_ATTEMPTS; attempt++) {
      const report = this.studentReports.get(submissionId);
      const status = report?.check?.status;
      const isAwaitingQueue = Boolean(report) && !status && report!.visibility !== 'hidden';
      const shouldPoll = status ? isCheckInFlight(status) : isAwaitingQueue && attempt < POLL_UNQUEUED_GRACE_ATTEMPTS;
      if (!shouldPoll) return;

      await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
      if (token !== this.studentPollToken) return;

      await this.fetchStudentReport(courseId, exerciseId, submissionId);
    }
  }

  stopStudentPolling() {
    this.studentPollToken++;
  }
}

export const originalityApi = new OriginalityApi();
