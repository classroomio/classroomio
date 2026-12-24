import { AppError, ErrorCodes } from '@api/utils/errors';
import {
  createCourseCertificateIssue,
  createCourseCompletionNotificationEvent,
  createCourseCompletionRecord,
  createCourseCompletionRecords,
  getComplianceSettingsByCourseIds,
  getComplianceCycleStartIso,
  getCourseComplianceHistoryRows,
  getCourseCurrentComplianceRows,
  getLatestComplianceRecordsByProfiles,
  getOrgComplianceLearnerRows,
  getStudentCourseMembersForCompliance,
  listComplianceRecordsReadyForExpiry,
  listLatestComplianceRecordsForReminderScan,
  updateCourseCertificateIssueStatusByRecordId,
  updateCourseCompletionRecord,
  type OrgComplianceLearnerRow
} from '@cio/db/queries/course/compliance';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { getCourseById } from '@cio/db/queries/course';
import { deleteActivityCompletions, getActivitiesByCourseId } from '@cio/db/queries/activity/activity';
import { getScormActivityStatsForProfile } from '@cio/db/queries/scorm/report';
import { resetActivityLearnerState } from '@cio/core/services/activity/providers';

import { ROLE } from '@cio/utils/constants';
import type {
  TCourseComplianceExtend,
  TCourseComplianceReset,
  TCourseComplianceWaive
} from '@cio/utils/validation/course/compliance';
import type { TCourseCompletionRecord } from '@cio/db/types';
import { getExerciseMaxPoints, getStudentExerciseSubmissions } from '@cio/db/queries/course/exercise-results';
import { getProfileByGroupMemberId } from '@cio/db/queries/course/people';
import { getGroupMemberIdByCourseAndProfile, getUserCourseRole } from '@cio/db/queries/group/group';
import { getCourseCertificationRow } from '@cio/db/queries/course/course';
import { emitCourseWebhookEvent, emitWebhookEvent } from '@cio/core/services/webhook/emit';
import type { TWebhookComplianceTrigger } from '@cio/utils/constants/webhook';
import { syncCourseProgressInLearningPaths } from '@api/services/learning-path';
import { orgHasCertificatesEnabled } from './certificate-plan';
import { buildCertificateWebhookInput, evaluateCourseCertification } from './completion';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { verifyCodeExists } from '@cio/db/queries/certificate/certificate';
import { generateVerifyCode } from '@cio/utils/certificate/verify-code';
import { pathCertificatesReplaceCourseCertificate } from '@cio/db/queries/learning-path';

export type ComplianceSyncSource = 'submission' | 'lesson' | 'activity';

type ComplianceStatus =
  | 'not_started'
  | 'in_progress'
  | 'compliant'
  | 'expiring_soon'
  | 'in_grace_period'
  | 'non_compliant'
  | 'waived';

type ComplianceSettings = NonNullable<Awaited<ReturnType<typeof getComplianceCourseOrThrow>>['compliance']>;

function ensureFutureOrPresentIsoDate(dateIso: string, field: string) {
  const date = new Date(dateIso);
  if (Number.isNaN(date.getTime())) {
    throw new AppError('Invalid date provided', ErrorCodes.VALIDATION_ERROR, 400, field);
  }
}

/**
 * Refreshes learning-path caches after compliance latest-cycle statuses
 * change. A course counts as done on a path by its recorded completion, so
 * waivers, resets, extensions, expiries and reminder-scan flips must sync the
 * same way learner events do. Request handlers call it fire-and-forget (the
 * writes already committed); cron callers await it.
 */
async function syncLearningPathsForComplianceProfiles(courseId: string, profileIds: string[]): Promise<void> {
  if (profileIds.length === 0) {
    return;
  }

  const outcomes = await Promise.allSettled(
    profileIds.map((profileId) => syncCourseProgressInLearningPaths(courseId, profileId))
  );

  const failed = outcomes.filter((outcome) => outcome.status === 'rejected').length;
  if (failed > 0) {
    console.error('Failed to sync learning path progress after a compliance change:', { courseId, failed });
  }
}

function getReminderEventType(daysUntilDue: number) {
  return `reminder_${daysUntilDue}d`;
}

function addMonths(isoDate: string, months: number) {
  const date = new Date(isoDate);
  date.setUTCMonth(date.getUTCMonth() + months);
  return date.toISOString();
}

function getWholeDaysUntil(startDate: Date, endDate: Date) {
  const millisecondsPerDay = 24 * 60 * 60 * 1000;
  return Math.ceil((endDate.getTime() - startDate.getTime()) / millisecondsPerDay);
}

function getStatusCounts(records: Array<{ record: TCourseCompletionRecord | null }>) {
  const counts: Record<ComplianceStatus | 'no_record', number> = {
    no_record: 0,
    not_started: 0,
    in_progress: 0,
    compliant: 0,
    expiring_soon: 0,
    in_grace_period: 0,
    non_compliant: 0,
    waived: 0
  };

  for (const row of records) {
    if (!row.record) {
      counts.no_record += 1;
      continue;
    }

    const status = row.record.status as ComplianceStatus;
    counts[status] = (counts[status] ?? 0) + 1;
  }

  return counts;
}

type TComplianceEventRecord = Pick<
  TCourseCompletionRecord,
  'id' | 'courseId' | 'groupMemberId' | 'profileId' | 'cycleNumber' | 'dueDate' | 'validUntil'
>;

async function emitComplianceStatusChanged(
  record: TComplianceEventRecord,
  change: {
    status: string;
    previousStatus: string | null;
    trigger: TWebhookComplianceTrigger;
    actorProfileId?: string | null;
  }
) {
  await emitCourseWebhookEvent(record.courseId, 'compliance.record.status_changed', {
    recordId: record.id,
    memberId: record.groupMemberId,
    profileId: record.profileId,
    cycleNumber: record.cycleNumber,
    status: change.status,
    previousStatus: change.previousStatus,
    trigger: change.trigger,
    dueDate: record.dueDate,
    validUntil: record.validUntil,
    actorProfileId: change.actorProfileId ?? null
  });
}

async function emitComplianceCompletionWebhookEvents(params: {
  courseId: string;
  groupMemberId: string;
  profileId: string;
  record: TComplianceEventRecord;
  previousStatus: string;
  completedAt: string;
  validUntil: string;
  certificateIssue: {
    id: string;
    issuedAt: string;
    expiresAt: string | null;
    cycleNumber: number;
    status: string;
    verifyCode: string | null;
  } | null;
  certificateReplaced: boolean;
}) {
  const { courseId, groupMemberId, profileId, record, certificateIssue, completedAt, validUntil, certificateReplaced } =
    params;

  await emitComplianceStatusChanged(
    { ...record, validUntil },
    { status: 'compliant', previousStatus: params.previousStatus, trigger: 'submission' }
  );

  const courseRow = await getCourseCertificationRow(courseId);

  if (!courseRow) return;

  await emitWebhookEvent(courseRow.orgId, 'course.completed', {
    courseId,
    memberId: groupMemberId,
    profileId,
    completedAt
  });

  if (certificateReplaced) return;

  const certificatesEnabled = await orgHasCertificatesEnabled(courseRow.orgId);

  if (!certificatesEnabled) return;

  const issuedAt = certificateIssue?.issuedAt ?? completedAt;
  const stored = certificateIssue ?? {
    id: null,
    cycleNumber: record.cycleNumber,
    expiresAt: validUntil,
    status: 'valid',
    verifyCode: null
  };
  const certificate = buildCertificateWebhookInput({ courseRow, profileId, issuedAt, stored });

  await emitWebhookEvent(courseRow.orgId, 'course.certificate.issued', {
    courseId,
    memberId: groupMemberId,
    profileId,
    completedAt: issuedAt,
    certificate
  });
}

async function getComplianceCourseOrThrow(courseId: string, dbClient: DbOrTxClient = db) {
  const [course] = await getCourseById(courseId, dbClient);

  if (!course) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (course.type !== 'COMPLIANCE' || !course.compliance) {
    throw new AppError('Course is not a compliance course', ErrorCodes.VALIDATION_ERROR, 400);
  }

  return course;
}

async function assertCourseComplianceHistoryAccess(
  courseId: string,
  currentProfileId: string,
  targetProfileId: string
) {
  if (currentProfileId === targetProfileId) {
    return;
  }

  const roleId = await getUserCourseRole(courseId, currentProfileId);

  if (roleId !== ROLE.ADMIN && roleId !== ROLE.TUTOR) {
    throw new AppError('You do not have permission to view this learner', ErrorCodes.VALIDATION_ERROR, 403);
  }
}

async function getTargetStudentMembers(courseId: string, profileIds?: string[]) {
  const students = await getStudentCourseMembersForCompliance(courseId, profileIds);

  if (profileIds && students.length !== profileIds.length) {
    throw new AppError(
      'One or more learners were not found in this course',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'profileIds'
    );
  }

  return students;
}

/**
 * Resolves the initial compliance cycle due date from the course certificate
 * deadline. Returns `null` when no deadline is set — callers must then skip
 * record creation (enrollment itself is still allowed). Throws only when a
 * deadline is present but malformed.
 */
function getComplianceInitialDueDate(
  course: Pick<Awaited<ReturnType<typeof getComplianceCourseOrThrow>>, 'certificate'>
): string | null {
  const dueDate = course.certificate?.deadline ?? null;

  if (!dueDate) {
    return null;
  }

  const parsedDueDate = new Date(dueDate);
  if (Number.isNaN(parsedDueDate.getTime())) {
    throw new AppError(
      'Compliance course deadline is invalid',
      ErrorCodes.VALIDATION_ERROR,
      400,
      'certificate.deadline'
    );
  }

  return dueDate;
}

function getCurrentIncompleteRecord(record: TCourseCompletionRecord | undefined | null) {
  if (!record) {
    return null;
  }

  if (record.completedAt) {
    return null;
  }

  return record;
}

/**
 * When a waived record was waived: a re-waive keeps the original date, anything else is waived at `nowIso`.
 */
function getWaivedAt(record: TCourseCompletionRecord, nowIso: string) {
  if (record.status === 'waived' && record.waivedAt) {
    return record.waivedAt;
  }

  return nowIso;
}

async function getComplianceCompletionSnapshot(params: {
  groupMemberId: string;
  profileId: string;
  course: { id: string; format: string };
  exerciseId?: string | null;
}): Promise<{ score: number | null; attempts: number | null; minutes?: number | null }> {
  const { groupMemberId, exerciseId } = params;

  if (!exerciseId) {
    const activities = await getActivitiesByCourseId(params.course.id);
    if (activities.length > 0) {
      const activityIds = activities.map((activity) => activity.id);
      const sinceIso = await getComplianceCycleStartIso(params.course.id, params.profileId);
      const stats = await getScormActivityStatsForProfile(activityIds, params.profileId, db, sinceIso);
      if (stats.length > 0) {
        const scored = stats.filter((stat) => stat.bestScorePercent !== null);
        const avgScore =
          scored.length > 0
            ? Math.round(scored.reduce((total, stat) => total + (stat.bestScorePercent ?? 0), 0) / scored.length)
            : null;
        const totalAttempts = stats.reduce((total, stat) => total + stat.attempts, 0);
        const totalMinutes = Math.floor(stats.reduce((total, stat) => total + stat.timeSpentSeconds, 0) / 60);

        return {
          score: avgScore,
          attempts: totalAttempts,
          minutes: totalMinutes
        };
      }
    }

    return {
      score: null,
      attempts: null
    };
  }

  const [maxPoints, submissions] = await Promise.all([
    getExerciseMaxPoints(exerciseId),
    getStudentExerciseSubmissions(groupMemberId, exerciseId)
  ]);
  const completedSubmissions = submissions.filter((submission) => submission.gradingState === 'completed');

  if (completedSubmissions.length === 0 || maxPoints <= 0) {
    return {
      score: null,
      attempts: submissions.length
    };
  }

  const bestScorePercent = completedSubmissions.reduce((highestPercent, submission) => {
    const totalPoints = Number(submission.total ?? 0);
    const nextPercent = Math.round((totalPoints / maxPoints) * 100);

    return Math.max(highestPercent, nextPercent);
  }, 0);

  return {
    score: bestScorePercent,
    attempts: submissions.length
  };
}

async function ensureComplianceEnrollmentRecordForLearner(
  courseId: string,
  groupMemberId: string,
  profileId: string,
  dbClient: DbOrTxClient = db,
  options: { emitEnrollmentEvent?: boolean } = {}
) {
  const emitEnrollmentEvent = options.emitEnrollmentEvent ?? dbClient === db;
  const course = await getComplianceCourseOrThrow(courseId, dbClient);
  const dueDate = getComplianceInitialDueDate(course);

  if (!dueDate) {
    return null;
  }

  const [existingRecord] = await getLatestComplianceRecordsByProfiles(courseId, [profileId], dbClient);

  if (existingRecord) {
    return existingRecord;
  }

  const created = await createCourseCompletionRecord(
    {
      courseId,
      groupMemberId,
      profileId,
      cycleNumber: 1,
      status: 'not_started',
      dueDate,
      attempts: 0,
      timeSpentMinutes: 0
    },
    dbClient
  );

  if (created && emitEnrollmentEvent) {
    await emitComplianceEnrollmentEvents([created]);
  }

  return created;
}

/**
 * Announces new compliance records. Call it after the transaction that created them commits.
 */
export async function emitComplianceEnrollmentEvents(records: TCourseCompletionRecord[]) {
  for (const record of records) {
    await emitComplianceStatusChanged(record, {
      status: 'not_started',
      previousStatus: null,
      trigger: 'enrollment'
    });
  }
}

/**
 * Creates the missing compliance records. With a transaction client it announces nothing; the caller emits
 * `createdRecords` through `emitComplianceEnrollmentEvents` once the transaction commits.
 */
export async function ensureComplianceEnrollmentRecordsForProfiles(
  courseIds: string[],
  profileIds: string[],
  dbClient: DbOrTxClient = db
) {
  const createdRecords: TCourseCompletionRecord[] = [];

  if (courseIds.length === 0 || profileIds.length === 0) {
    return {
      createdCount: 0,
      createdRecords
    };
  }

  const courses = await getComplianceSettingsByCourseIds([...new Set(courseIds)], dbClient);

  for (const course of courses) {
    if (course.type !== 'COMPLIANCE' || !course.compliance) {
      continue;
    }

    const dueDate = getComplianceInitialDueDate(course);
    if (!dueDate) {
      continue;
    }

    const learners = await getStudentCourseMembersForCompliance(course.id, profileIds, dbClient);
    const groupMemberIdByProfileId = new Map(
      learners.flatMap(({ member }) => (member.profileId ? [[member.profileId, member.id] as const] : []))
    );

    if (groupMemberIdByProfileId.size === 0) {
      continue;
    }

    const existingRecords = await getLatestComplianceRecordsByProfiles(
      course.id,
      [...groupMemberIdByProfileId.keys()],
      dbClient
    );
    const profilesWithRecord = new Set(existingRecords.map((record) => record.profileId));

    const created = await createCourseCompletionRecords(
      [...groupMemberIdByProfileId]
        .filter(([profileId]) => !profilesWithRecord.has(profileId))
        .map(([profileId, groupMemberId]) => ({
          courseId: course.id,
          groupMemberId,
          profileId,
          cycleNumber: 1,
          status: 'not_started',
          dueDate,
          attempts: 0,
          timeSpentMinutes: 0
        })),
      dbClient
    );

    createdRecords.push(...created);
  }

  if (dbClient === db && createdRecords.length > 0) {
    await emitComplianceEnrollmentEvents(createdRecords);
  }

  return {
    createdCount: createdRecords.length,
    createdRecords
  };
}

/**
 * Syncs a learner's compliance record from course completion state.
 * Lessons call this after completion; submissions and activities do the same.
 * A supplied time is the caller's authoritative value and is stored as given;
 * when omitted the stored value is kept.
 */
export async function syncComplianceProgressForMember(
  courseId: string,
  profileId: string,
  source: ComplianceSyncSource = 'submission',
  timeSpentMinutes?: number,
  exerciseId?: string | null
) {
  const [course] = await getCourseById(courseId);

  if (!course || course.type !== 'COMPLIANCE') {
    return null;
  }

  const groupMemberId = await getGroupMemberIdByCourseAndProfile(courseId, profileId);

  if (!groupMemberId) {
    return null;
  }

  const activeRecord = await ensureComplianceEnrollmentRecordForLearner(courseId, groupMemberId, profileId);

  if (!activeRecord) {
    return {
      status: 'not_started',
      completed: false
    };
  }

  const suppliedMinutes =
    typeof timeSpentMinutes === 'number' && Number.isFinite(timeSpentMinutes) && timeSpentMinutes >= 0
      ? Math.floor(timeSpentMinutes)
      : null;
  const activeMinutes = activeRecord.timeSpentMinutes ?? 0;
  const progressStartedAt = activeRecord.startedAt ?? new Date().toISOString();

  if (!activeRecord.completedAt && activeRecord.status === 'not_started') {
    const progressUpdate: { status: string; startedAt: string; timeSpentMinutes?: number } = {
      status: 'in_progress',
      startedAt: progressStartedAt
    };

    if (suppliedMinutes !== null) {
      progressUpdate.timeSpentMinutes = suppliedMinutes;
    }

    await updateCourseCompletionRecord(activeRecord.id, progressUpdate);
    await emitComplianceStatusChanged(activeRecord, {
      status: 'in_progress',
      previousStatus: 'not_started',
      trigger: 'submission'
    });
  } else if (suppliedMinutes !== null && suppliedMinutes !== activeMinutes) {
    await updateCourseCompletionRecord(activeRecord.id, {
      timeSpentMinutes: suppliedMinutes
    });
  }

  const evaluation = await evaluateCourseCertification(courseId, profileId);
  const deadlinePassed = evaluation.blockers?.some((blocker) => blocker.code === 'CERT_DEADLINE_PASSED') ?? false;

  if (!evaluation.hasCompletedAllContent || deadlinePassed) {
    return {
      status: 'in_progress',
      completed: false
    };
  }

  const latestRecord = await ensureComplianceEnrollmentRecordForLearner(courseId, groupMemberId, profileId);

  if (!latestRecord) {
    return {
      status: 'not_started',
      completed: false
    };
  }

  if (latestRecord.completedAt) {
    return {
      status: latestRecord.status,
      completed: true
    };
  }

  const completedAt = new Date().toISOString();
  const validUntil = addMonths(completedAt, course.compliance?.retakeIntervalMonths ?? 0);
  const completionSnapshot = await getComplianceCompletionSnapshot({
    groupMemberId,
    profileId,
    course,
    exerciseId
  });
  const finalMinutes = suppliedMinutes ?? completionSnapshot.minutes ?? latestRecord.timeSpentMinutes;
  const finalScore = completionSnapshot.score ?? latestRecord.score;
  const finalAttempts = completionSnapshot.attempts ?? latestRecord.attempts;
  const finalStartedAt = latestRecord.startedAt ?? completedAt;
  const replacedByPath = await pathCertificatesReplaceCourseCertificate(courseId, profileId);

  const certificateIssue = await db.transaction(async (tx) => {
    const compliantUpdate: {
      status: string;
      startedAt: string;
      completedAt: string;
      validUntil: string;
      score: number | null;
      attempts: number | null;
      timeSpentMinutes?: number | null;
    } = {
      status: 'compliant',
      startedAt: finalStartedAt,
      completedAt,
      validUntil,
      score: finalScore,
      attempts: finalAttempts
    };

    if (finalMinutes !== null && finalMinutes !== undefined) {
      compliantUpdate.timeSpentMinutes = finalMinutes;
    }

    await updateCourseCompletionRecord(latestRecord.id, compliantUpdate, tx);

    if (!course.certificate?.isDownloadable || replacedByPath) return null;

    let verifyCode: string | null = null;
    const organizationId = await getCourseOrganizationId(courseId, tx);
    const certificatesEnabled = organizationId ? await orgHasCertificatesEnabled(organizationId) : false;

    if (certificatesEnabled) {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const candidate = generateVerifyCode();
        const exists = await verifyCodeExists(candidate, tx);
        if (!exists) {
          verifyCode = candidate;
          break;
        }
      }
    }

    return createCourseCertificateIssue(
      {
        courseId,
        profileId,
        courseCompletionRecordId: latestRecord.id,
        cycleNumber: latestRecord.cycleNumber,
        expiresAt: validUntil,
        status: 'valid',
        verifyCode
      },
      tx
    );
  });

  await emitComplianceCompletionWebhookEvents({
    courseId,
    groupMemberId,
    profileId,
    record: latestRecord,
    previousStatus: latestRecord.status,
    completedAt,
    validUntil,
    certificateIssue,
    certificateReplaced: replacedByPath
  });

  return {
    status: 'compliant',
    completed: true,
    validUntil
  };
}

export async function syncComplianceProgressFromSubmission(
  courseId: string,
  groupMemberId: string,
  exerciseId?: string | null
) {
  const profile = await getProfileByGroupMemberId(groupMemberId);

  if (!profile) {
    return null;
  }

  return syncComplianceProgressForMember(courseId, profile.id, 'submission', undefined, exerciseId);
}

export async function getCourseComplianceOverview(courseId: string) {
  const course = await getComplianceCourseOrThrow(courseId);
  const rows = await getCourseCurrentComplianceRows(courseId);
  const counts = getStatusCounts(rows);

  return {
    courseId: course.id,
    compliance: course.compliance,
    summary: {
      totalLearners: rows.length,
      noRecord: counts.no_record,
      notStarted: counts.not_started,
      inProgress: counts.in_progress,
      compliant: counts.compliant,
      expiringSoon: counts.expiring_soon,
      inGracePeriod: counts.in_grace_period,
      nonCompliant: counts.non_compliant,
      waived: counts.waived
    },
    learners: rows.map((row) => ({
      groupMemberId: row.member.id,
      profileId: row.member.profileId,
      fullname: row.profile?.fullname ?? null,
      username: row.profile?.username ?? null,
      email: row.profile?.email ?? row.member.email ?? null,
      status: row.record?.status ?? 'not_started',
      cycleNumber: row.record?.cycleNumber ?? null,
      dueDate: row.record?.dueDate ?? null,
      completedAt: row.record?.completedAt ?? null,
      validUntil: row.record?.validUntil ?? null,
      score: row.record?.score ?? null,
      attempts: row.record?.attempts ?? 0,
      waiverExpiresAt: row.record?.waiverExpiresAt ?? null
    }))
  };
}

export async function getLearnerComplianceHistory(courseId: string, currentProfileId: string, targetProfileId: string) {
  await getComplianceCourseOrThrow(courseId);
  await assertCourseComplianceHistoryAccess(courseId, currentProfileId, targetProfileId);

  const history = await getCourseComplianceHistoryRows(courseId, targetProfileId);

  if (!history.member) {
    throw new AppError('Learner not found in this course', ErrorCodes.NOT_FOUND, 404);
  }

  return {
    learner: {
      groupMemberId: history.member.id,
      profileId: history.member.profileId,
      fullname: history.profile?.fullname ?? null,
      username: history.profile?.username ?? null,
      avatarUrl: history.profile?.avatarUrl ?? null,
      email: history.profile?.email ?? history.member.email ?? null
    },
    currentRecord: history.records[0] ?? null,
    history: history.records
  };
}

export async function resetCourseCompliance(
  courseId: string,
  payload: TCourseComplianceReset,
  actorProfileId: string | null = null
) {
  await getComplianceCourseOrThrow(courseId);
  ensureFutureOrPresentIsoDate(payload.dueDate, 'dueDate');

  const students = await getTargetStudentMembers(courseId, payload.profileIds);
  const profileIds = students.flatMap((student) => (student.member.profileId ? [student.member.profileId] : []));
  const existingRecords = await getLatestComplianceRecordsByProfiles(courseId, profileIds);
  const recordByProfileId = new Map(existingRecords.map((record) => [record.profileId, record]));

  let createdCount = 0;
  let updatedCount = 0;
  const statusChanges: Array<Parameters<typeof emitComplianceStatusChanged>> = [];

  await db.transaction(async (tx) => {
    const activities = await getActivitiesByCourseId(courseId, tx);
    const activityIds = activities.map((activity) => activity.id);

    for (const student of students) {
      const profileId = student.member.profileId;
      if (!profileId) {
        continue;
      }

      if (activityIds.length > 0) {
        await deleteActivityCompletions(activityIds, profileId, tx);
        await resetActivityLearnerState(activityIds, profileId, tx);
      }

      const existingRecord = recordByProfileId.get(profileId);
      if (!existingRecord) {
        const created = await createCourseCompletionRecord(
          {
            courseId,
            groupMemberId: student.member.id,
            profileId,
            cycleNumber: 1,
            status: 'not_started',
            dueDate: payload.dueDate,
            attempts: 0,
            timeSpentMinutes: 0
          },
          tx
        );
        if (created) {
          statusChanges.push([
            created,
            { status: 'not_started', previousStatus: null, trigger: 'reset', actorProfileId }
          ]);
        }
        createdCount += 1;
        continue;
      }

      if (existingRecord.status !== 'not_started') {
        statusChanges.push([
          { ...existingRecord, dueDate: payload.dueDate, validUntil: null },
          { status: 'not_started', previousStatus: existingRecord.status, trigger: 'reset', actorProfileId }
        ]);
      }

      await updateCourseCompletionRecord(
        existingRecord.id,
        {
          status: 'not_started',
          dueDate: payload.dueDate,
          startedAt: null,
          completedAt: null,
          validUntil: null,
          expiredAt: null,
          score: null,
          attempts: 0,
          timeSpentMinutes: 0,
          waivedBy: null,
          waiverReason: null,
          waiverExpiresAt: null,
          waivedAt: null
        },
        tx
      );
      updatedCount += 1;
    }
  });

  for (const change of statusChanges) {
    await emitComplianceStatusChanged(...change);
  }
  void syncLearningPathsForComplianceProfiles(courseId, profileIds).catch((syncError) => {
    console.error('Failed to sync learning path progress after a compliance reset:', syncError);
  });

  return {
    createdCount,
    updatedCount,
    learnerCount: students.length,
    dueDate: payload.dueDate
  };
}

export async function extendCourseCompliance(
  courseId: string,
  payload: TCourseComplianceExtend,
  actorProfileId: string | null = null
) {
  await getComplianceCourseOrThrow(courseId);
  ensureFutureOrPresentIsoDate(payload.dueDate, 'dueDate');

  const students = await getTargetStudentMembers(courseId, payload.profileIds);
  const profileIds = students.flatMap((student) => (student.member.profileId ? [student.member.profileId] : []));
  const existingRecords = await getLatestComplianceRecordsByProfiles(courseId, profileIds);
  const recordByProfileId = new Map(existingRecords.map((record) => [record.profileId, record]));

  let createdCount = 0;
  let updatedCount = 0;
  let skippedCount = 0;
  const statusChanges: Array<Parameters<typeof emitComplianceStatusChanged>> = [];

  await db.transaction(async (tx) => {
    for (const student of students) {
      const profileId = student.member.profileId;
      if (!profileId) {
        continue;
      }

      const existingRecord = getCurrentIncompleteRecord(recordByProfileId.get(profileId));
      if (!existingRecord) {
        const latestRecord = recordByProfileId.get(profileId);
        if (latestRecord?.completedAt) {
          skippedCount += 1;
          continue;
        }

        const nextCycleNumber = latestRecord ? latestRecord.cycleNumber + 1 : 1;
        const created = await createCourseCompletionRecord(
          {
            courseId,
            groupMemberId: student.member.id,
            profileId,
            cycleNumber: nextCycleNumber,
            status: 'not_started',
            dueDate: payload.dueDate,
            attempts: 0,
            timeSpentMinutes: 0
          },
          tx
        );
        if (created) {
          statusChanges.push([
            created,
            { status: 'not_started', previousStatus: latestRecord?.status ?? null, trigger: 'extend', actorProfileId }
          ]);
        }

        if (nextCycleNumber > 1) {
          const activities = await getActivitiesByCourseId(courseId, tx);
          if (activities.length > 0) {
            const activityIds = activities.map((activity) => activity.id);
            await deleteActivityCompletions(activityIds, profileId, tx);
          }
        }

        createdCount += 1;
        continue;
      }

      await updateCourseCompletionRecord(
        existingRecord.id,
        {
          dueDate: payload.dueDate
        },
        tx
      );
      updatedCount += 1;
    }
  });

  for (const change of statusChanges) {
    await emitComplianceStatusChanged(...change);
  }
  void syncLearningPathsForComplianceProfiles(courseId, profileIds).catch((syncError) => {
    console.error('Failed to sync learning path progress after a compliance extension:', syncError);
  });

  return {
    createdCount,
    updatedCount,
    skippedCount,
    learnerCount: students.length,
    dueDate: payload.dueDate
  };
}

export async function waiveCourseCompliance(courseId: string, actorProfileId: string, payload: TCourseComplianceWaive) {
  await getComplianceCourseOrThrow(courseId);

  if (payload.waiverExpiresAt) {
    ensureFutureOrPresentIsoDate(payload.waiverExpiresAt, 'waiverExpiresAt');
  }

  const students = await getTargetStudentMembers(courseId, payload.profileIds);
  const profileIds = students.flatMap((student) => (student.member.profileId ? [student.member.profileId] : []));
  const existingRecords = await getLatestComplianceRecordsByProfiles(courseId, profileIds);
  const recordByProfileId = new Map(existingRecords.map((record) => [record.profileId, record]));

  let updatedCount = 0;
  let skippedCount = 0;
  const waivedProfileIds: string[] = [];
  const waivedRecords: TCourseCompletionRecord[] = [];
  const waivedNowIso = new Date().toISOString();

  await db.transaction(async (tx) => {
    for (const student of students) {
      const profileId = student.member.profileId;
      if (!profileId) {
        continue;
      }

      const existingRecord = getCurrentIncompleteRecord(recordByProfileId.get(profileId));
      if (!existingRecord) {
        skippedCount += 1;
        continue;
      }

      waivedRecords.push(existingRecord);
      const waivedAt = getWaivedAt(existingRecord, waivedNowIso);

      await updateCourseCompletionRecord(
        existingRecord.id,
        {
          status: 'waived',
          waivedBy: actorProfileId,
          waiverReason: payload.waiverReason ?? null,
          waiverExpiresAt: payload.waiverExpiresAt ?? null,
          waivedAt
        },
        tx
      );
      updatedCount += 1;
      waivedProfileIds.push(profileId);
    }
  });

  for (const record of waivedRecords) {
    await emitComplianceStatusChanged(record, {
      status: 'waived',
      previousStatus: record.status,
      trigger: 'waive',
      actorProfileId
    });
    await emitCourseWebhookEvent(courseId, 'compliance.record.waived', {
      recordId: record.id,
      memberId: record.groupMemberId,
      profileId: record.profileId,
      cycleNumber: record.cycleNumber,
      reason: payload.waiverReason ?? null,
      waiverExpiresAt: payload.waiverExpiresAt ?? null,
      actorProfileId
    });
  }
  void syncLearningPathsForComplianceProfiles(courseId, waivedProfileIds).catch((syncError) => {
    console.error('Failed to sync learning path progress after a compliance waiver:', syncError);
  });

  return {
    updatedCount,
    skippedCount,
    learnerCount: students.length,
    waiverExpiresAt: payload.waiverExpiresAt ?? null
  };
}

export async function runComplianceExpiryCheck() {
  const nowIso = new Date().toISOString();
  const records = await listComplianceRecordsReadyForExpiry(nowIso);

  let processedCount = 0;
  let createdCycleCount = 0;
  let skippedCount = 0;
  const expiredByCourseId = new Map<string, string[]>();
  const newCycles: Array<Parameters<typeof emitComplianceStatusChanged>> = [];

  for (const record of records) {
    if (!record.validUntil) {
      skippedCount += 1;
      continue;
    }

    const nextDueDate = record.validUntil;

    await db.transaction(async (tx) => {
      await updateCourseCompletionRecord(
        record.id,
        {
          expiredAt: nowIso
        },
        tx
      );

      await updateCourseCertificateIssueStatusByRecordId(record.id, 'expired', tx);

      const created = await createCourseCompletionRecord(
        {
          courseId: record.courseId,
          groupMemberId: record.groupMemberId,
          profileId: record.profileId,
          cycleNumber: record.cycleNumber + 1,
          status: 'not_started',
          dueDate: nextDueDate,
          attempts: 0,
          timeSpentMinutes: 0
        },
        tx
      ).catch((error) => {
        if (error instanceof Error && error.message.includes('duplicate key value')) {
          return null;
        }

        throw error;
      });

      processedCount += 1;
      if (created) {
        const activities = await getActivitiesByCourseId(record.courseId, tx);
        if (activities.length > 0) {
          const activityIds = activities.map((activity) => activity.id);
          await deleteActivityCompletions(activityIds, record.profileId, tx);
        }

        createdCycleCount += 1;
        newCycles.push([created, { status: 'not_started', previousStatus: record.status, trigger: 'expiry_scan' }]);
      } else {
        skippedCount += 1;
      }
    });

    // Expiry opens a fresh cycle, so a previously compliant course stops
    // counting as done on its paths until the learner completes the renewal.
    const expiredProfiles = expiredByCourseId.get(record.courseId) ?? [];
    expiredProfiles.push(record.profileId);
    expiredByCourseId.set(record.courseId, expiredProfiles);
  }

  for (const [courseId, profileIds] of expiredByCourseId) {
    await syncLearningPathsForComplianceProfiles(courseId, profileIds);
  }

  for (const change of newCycles) {
    await emitComplianceStatusChanged(...change);
  }

  return {
    processedCount,
    createdCycleCount,
    skippedCount
  };
}

export async function runComplianceReminderScan() {
  const now = new Date();
  const rows = await listLatestComplianceRecordsForReminderScan();

  let scannedCount = 0;
  let statusUpdatedCount = 0;
  let reminderEventCount = 0;

  for (const row of rows) {
    scannedCount += 1;

    const compliance = row.course.compliance as ComplianceSettings | null;
    if (!compliance) {
      continue;
    }

    if (row.record.status === 'waived') {
      continue;
    }

    const dueDate = new Date(row.record.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      continue;
    }

    const daysUntilDue = getWholeDaysUntil(now, dueDate);
    const gracePeriodDays = compliance.gracePeriodDays ?? 0;
    let nextStatus: ComplianceStatus | null = null;

    if (daysUntilDue < 0) {
      const gracePeriodEndsAt = new Date(dueDate.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000);
      nextStatus = gracePeriodDays > 0 && now <= gracePeriodEndsAt ? 'in_grace_period' : 'non_compliant';
    } else if ((compliance.reminderDaysBefore ?? []).includes(daysUntilDue)) {
      nextStatus = 'expiring_soon';

      const createdEvent = await createCourseCompletionNotificationEvent({
        courseCompletionRecordId: row.record.id,
        channel: 'email',
        eventType: getReminderEventType(daysUntilDue)
      });

      if (createdEvent) {
        reminderEventCount += 1;
      }
    }

    if (nextStatus && row.record.status !== nextStatus) {
      await updateCourseCompletionRecord(row.record.id, { status: nextStatus });
      statusUpdatedCount += 1;
      await emitComplianceStatusChanged(row.record, {
        status: nextStatus,
        previousStatus: row.record.status,
        trigger: 'reminder_scan'
      });
    }
  }

  return {
    scannedCount,
    statusUpdatedCount,
    reminderEventCount
  };
}

type OrgComplianceStatus = ComplianceStatus | 'no_record';

const STATUS_KEYS: OrgComplianceStatus[] = [
  'compliant',
  'expiring_soon',
  'in_grace_period',
  'non_compliant',
  'waived',
  'in_progress',
  'not_started',
  'no_record'
];

function emptyStatusCounts() {
  const counts = {} as Record<OrgComplianceStatus, number>;
  for (const status of STATUS_KEYS) counts[status] = 0;
  return counts;
}

export type OrgComplianceOverview = {
  summary: {
    totalLearners: number;
    totalCourses: number;
    counts: Record<OrgComplianceStatus, number>;
  };
  courses: Array<{
    courseId: string;
    courseTitle: string;
    learnerCount: number;
    counts: Record<OrgComplianceStatus, number>;
  }>;
  learners: Array<{
    groupMemberId: string;
    profileId: string | null;
    fullname: string | null;
    email: string | null;
    avatarUrl: string | null;
    courseId: string;
    courseTitle: string;
    status: OrgComplianceStatus;
    cycleNumber: number | null;
    dueDate: string | null;
    completedAt: string | null;
    validUntil: string | null;
  }>;
};

/**
 * Aggregates compliance state across every COMPLIANCE course in an
 * organization. Returns status tallies, per-course breakdown, and the
 * flat learner-by-course list for the dashboard table.
 */
export async function getOrgComplianceOverview(orgId: string): Promise<OrgComplianceOverview> {
  const rows = await getOrgComplianceLearnerRows(orgId);

  const summaryCounts = emptyStatusCounts();
  const courseMap = new Map<
    string,
    { title: string; learnerCount: number; counts: Record<OrgComplianceStatus, number> }
  >();
  const uniqueLearners = new Set<string>();

  for (const row of rows) {
    const status = row.status as OrgComplianceStatus;
    summaryCounts[status] = (summaryCounts[status] ?? 0) + 1;
    if (row.profileId) uniqueLearners.add(row.profileId);

    let courseAcc = courseMap.get(row.courseId);
    if (!courseAcc) {
      courseAcc = { title: row.courseTitle, learnerCount: 0, counts: emptyStatusCounts() };
      courseMap.set(row.courseId, courseAcc);
    }
    courseAcc.learnerCount += 1;
    courseAcc.counts[status] = (courseAcc.counts[status] ?? 0) + 1;
  }

  return {
    summary: {
      totalLearners: uniqueLearners.size,
      totalCourses: courseMap.size,
      counts: summaryCounts
    },
    courses: Array.from(courseMap.entries()).map(([courseId, c]) => ({
      courseId,
      courseTitle: c.title,
      learnerCount: c.learnerCount,
      counts: c.counts
    })),
    learners: rows.map((row: OrgComplianceLearnerRow) => ({
      groupMemberId: row.groupMemberId,
      profileId: row.profileId,
      fullname: row.profile?.fullname ?? null,
      email: row.email,
      avatarUrl: row.profile?.avatarUrl ?? null,
      courseId: row.courseId,
      courseTitle: row.courseTitle,
      status: row.status as OrgComplianceStatus,
      cycleNumber: row.cycleNumber,
      dueDate: row.dueDate,
      completedAt: row.completedAt,
      validUntil: row.validUntil
    }))
  };
}
