import * as schema from '@db/schema';
import { db } from '@db/drizzle';
import { ROLE } from '@cio/utils/constants';
import { and, count, desc, eq, inArray, isNotNull, lt, or, sql } from 'drizzle-orm';

export type PluginHostedAccessScope = 'all' | 'tutor' | 'self';
export type PluginHostedMemberRole = 'admin' | 'tutor' | 'student';

export interface PluginOrganizationMemberRow {
  id: string;
  profileId: string;
  displayName: string;
  avatarUrl: string | null;
  role: PluginHostedMemberRole;
  status: 'ACTIVE';
  lastActiveAt: string | null;
  joinedAt: string;
}

export interface PluginSubmissionRow {
  id: string;
  courseId: string;
  exerciseId: string;
  profileId: string;
  legacyStatusId: number | null;
  gradingState: string;
  overallStatus: string;
  total: number;
  feedback: string | null;
  submittedAt: string;
  updatedAt: string;
}

export interface PluginQuestionScoreRow {
  questionId: string;
  points: number;
  maxPoints: number;
}

export interface PluginGradeRow {
  submissionId: string;
  courseId: string;
  exerciseId: string;
  profileId: string;
  total: number;
  maxPoints: number;
  gradingState: string;
  overallStatus: string;
  gradedAt: string | null;
  questionScores: PluginQuestionScoreRow[];
}

export interface PluginCohortMetadataRow {
  id: string;
  name: string;
  description: string | null;
  coverImage: string | null;
  status: 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
  courseCount: number;
  memberCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface PluginCohortMembershipRow {
  id: string;
  cohortId: string;
  profileId: string;
  displayName: string;
  avatarUrl: string | null;
  role: PluginHostedMemberRole;
  joinedAt: string;
}

export interface PluginAnalyticsSummaryRow {
  organizationId: string;
  courseId: string | null;
  totalCourses: number;
  publishedCourses: number;
  totalLearners: number;
  totalEnrollments: number;
  completedEnrollments: number;
  totalSubmissions: number;
  gradedSubmissions: number;
  totalCertificates: number;
}

const ROLE_NAME_BY_ID: Record<number, PluginHostedMemberRole> = {
  [ROLE.ADMIN]: 'admin',
  [ROLE.TUTOR]: 'tutor',
  [ROLE.STUDENT]: 'student'
};

const ROLE_ID_BY_NAME: Record<PluginHostedMemberRole, number> = {
  admin: ROLE.ADMIN,
  tutor: ROLE.TUTOR,
  student: ROLE.STUDENT
};

function mapRoleId(roleId: number): PluginHostedMemberRole {
  return ROLE_NAME_BY_ID[roleId] ?? 'student';
}

function mapRoleFilter(role?: PluginHostedMemberRole): number | null {
  return role ? (ROLE_ID_BY_NAME[role] ?? null) : null;
}

function resolveDisplayName(fullname?: string | null, username?: string | null): string {
  return fullname?.trim() || username?.trim() || 'User';
}

function normalizeLimit(limit?: number): number {
  return Math.max(1, Math.min(Number(limit) || 20, 100));
}

function encodeCompositeCursor(timestamp: string, id: string): string {
  return Buffer.from(`${timestamp}|${id}`, 'utf8').toString('base64url');
}

function parseCompositeCursor(cursor?: string | null): { timestamp: string; id: string } | null {
  if (!cursor) return null;

  try {
    const decoded = Buffer.from(cursor, 'base64url').toString('utf8');
    const separatorIdx = decoded.indexOf('|');
    if (separatorIdx <= 0) return null;

    const timestamp = decoded.slice(0, separatorIdx);
    const id = decoded.slice(separatorIdx + 1);
    if (timestamp && id) return { timestamp, id };
  } catch {
    return null;
  }

  return null;
}

function buildSubmissionScopeCondition(actorId: string, accessScope: PluginHostedAccessScope) {
  if (accessScope === 'self') {
    return eq(schema.groupmember.profileId, actorId);
  }

  if (accessScope === 'tutor') {
    return or(
      eq(schema.groupmember.profileId, actorId),
      sql<boolean>`exists (
        select 1 from "groupmember" gm_team
        where gm_team.group_id = ${schema.course.groupId}
          and gm_team.profile_id = ${actorId}
          and gm_team.role_id in (${ROLE.ADMIN}, ${ROLE.TUTOR})
      )`
    )!;
  }

  return undefined;
}

export async function getPluginOrganizationMembers(
  organizationId: string,
  options?: { limit?: number; cursor?: string | null; role?: PluginHostedMemberRole }
): Promise<{ items: PluginOrganizationMemberRow[]; nextCursor: string | null }> {
  const limit = normalizeLimit(options?.limit);
  const conditions = [
    eq(schema.organizationmember.organizationId, organizationId),
    eq(schema.organizationmember.status, 'ACTIVE'),
    isNotNull(schema.organizationmember.profileId)
  ];

  const roleIdFilter = mapRoleFilter(options?.role);
  if (roleIdFilter !== null) {
    conditions.push(eq(schema.organizationmember.roleId, roleIdFilter));
  }

  const parsedCursor = parseCompositeCursor(options?.cursor);
  if (parsedCursor) {
    const numericId = Number(parsedCursor.id);
    if (Number.isInteger(numericId)) {
      conditions.push(
        or(
          lt(schema.organizationmember.createdAt, parsedCursor.timestamp),
          and(
            eq(schema.organizationmember.createdAt, parsedCursor.timestamp),
            lt(schema.organizationmember.id, numericId)
          )
        )!
      );
    }
  }

  const rows = await db
    .select({
      id: schema.organizationmember.id,
      profileId: schema.organizationmember.profileId,
      roleId: schema.organizationmember.roleId,
      status: schema.organizationmember.status,
      lastActiveAt: schema.organizationmember.lastActiveAt,
      createdAt: schema.organizationmember.createdAt,
      fullname: schema.profile.fullname,
      username: schema.profile.username,
      avatarUrl: schema.profile.avatarUrl
    })
    .from(schema.organizationmember)
    .innerJoin(schema.profile, eq(schema.organizationmember.profileId, schema.profile.id))
    .where(and(...conditions))
    .orderBy(desc(schema.organizationmember.createdAt), desc(schema.organizationmember.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeCompositeCursor(lastRow.createdAt, String(lastRow.id)) : null;

  const items: PluginOrganizationMemberRow[] = pageRows
    .filter((row): row is typeof row & { profileId: string } => Boolean(row.profileId))
    .map((row) => ({
      id: row.profileId,
      profileId: row.profileId,
      displayName: resolveDisplayName(row.fullname, row.username),
      avatarUrl: row.avatarUrl ?? null,
      role: mapRoleId(row.roleId),
      status: 'ACTIVE',
      lastActiveAt: row.lastActiveAt ?? null,
      joinedAt: row.createdAt
    }));

  return { items, nextCursor };
}

export async function getPluginSubmissionsList(
  organizationId: string,
  actorId: string,
  accessScope: PluginHostedAccessScope,
  options?: { courseId?: string; exerciseId?: string; limit?: number; cursor?: string | null }
): Promise<{ items: PluginSubmissionRow[]; nextCursor: string | null }> {
  const limit = normalizeLimit(options?.limit);
  const conditions = [
    eq(schema.group.organizationId, organizationId),
    eq(schema.course.isTemplate, false),
    isNotNull(schema.submission.courseId),
    isNotNull(schema.groupmember.profileId)
  ];

  if (options?.courseId) {
    conditions.push(eq(schema.submission.courseId, options.courseId));
  }

  if (options?.exerciseId) {
    conditions.push(eq(schema.submission.exerciseId, options.exerciseId));
  }

  const scopeCondition = buildSubmissionScopeCondition(actorId, accessScope);
  if (scopeCondition) {
    conditions.push(scopeCondition);
  }

  const parsedCursor = parseCompositeCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.submission.createdAt, parsedCursor.timestamp),
        and(eq(schema.submission.createdAt, parsedCursor.timestamp), lt(schema.submission.id, parsedCursor.id))
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.submission.id,
      courseId: schema.submission.courseId,
      exerciseId: schema.submission.exerciseId,
      profileId: schema.groupmember.profileId,
      statusId: schema.submission.statusId,
      gradingState: schema.submission.gradingState,
      overallStatus: schema.submission.overallStatus,
      total: schema.submission.total,
      feedback: schema.submission.feedback,
      createdAt: schema.submission.createdAt,
      updatedAt: schema.submission.updatedAt
    })
    .from(schema.submission)
    .innerJoin(schema.course, eq(schema.submission.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(
      schema.groupmember,
      and(
        eq(schema.submission.submittedBy, schema.groupmember.id),
        eq(schema.groupmember.groupId, schema.course.groupId)
      )
    )
    .where(and(...conditions))
    .orderBy(desc(schema.submission.createdAt), desc(schema.submission.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    hasMore && lastRow && lastRow.createdAt ? encodeCompositeCursor(lastRow.createdAt, lastRow.id) : null;

  const items: PluginSubmissionRow[] = pageRows
    .filter((row): row is typeof row & { courseId: string; profileId: string } =>
      Boolean(row.courseId && row.profileId)
    )
    .map((row) => ({
      id: row.id,
      courseId: row.courseId,
      exerciseId: row.exerciseId,
      profileId: row.profileId,
      legacyStatusId: row.statusId !== null ? Number(row.statusId) : null,
      gradingState: row.gradingState,
      overallStatus: row.overallStatus,
      total: Number(row.total ?? 0),
      feedback: row.feedback ?? null,
      submittedAt: row.createdAt ?? new Date().toISOString(),
      updatedAt: row.updatedAt ?? row.createdAt ?? new Date().toISOString()
    }));

  return { items, nextCursor };
}

export async function getPluginSubmissionById(
  organizationId: string,
  submissionId: string,
  actorId: string,
  accessScope: PluginHostedAccessScope
): Promise<PluginSubmissionRow | null> {
  const conditions = [
    eq(schema.submission.id, submissionId),
    eq(schema.group.organizationId, organizationId),
    eq(schema.course.isTemplate, false),
    isNotNull(schema.submission.courseId),
    isNotNull(schema.groupmember.profileId)
  ];

  const scopeCondition = buildSubmissionScopeCondition(actorId, accessScope);
  if (scopeCondition) {
    conditions.push(scopeCondition);
  }

  const [row] = await db
    .select({
      id: schema.submission.id,
      courseId: schema.submission.courseId,
      exerciseId: schema.submission.exerciseId,
      profileId: schema.groupmember.profileId,
      statusId: schema.submission.statusId,
      gradingState: schema.submission.gradingState,
      overallStatus: schema.submission.overallStatus,
      total: schema.submission.total,
      feedback: schema.submission.feedback,
      createdAt: schema.submission.createdAt,
      updatedAt: schema.submission.updatedAt
    })
    .from(schema.submission)
    .innerJoin(schema.course, eq(schema.submission.courseId, schema.course.id))
    .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
    .innerJoin(
      schema.groupmember,
      and(
        eq(schema.submission.submittedBy, schema.groupmember.id),
        eq(schema.groupmember.groupId, schema.course.groupId)
      )
    )
    .where(and(...conditions))
    .limit(1);

  if (!row || !row.courseId || !row.profileId) return null;

  return {
    id: row.id,
    courseId: row.courseId,
    exerciseId: row.exerciseId,
    profileId: row.profileId,
    legacyStatusId: row.statusId !== null ? Number(row.statusId) : null,
    gradingState: row.gradingState,
    overallStatus: row.overallStatus,
    total: Number(row.total ?? 0),
    feedback: row.feedback ?? null,
    submittedAt: row.createdAt ?? new Date().toISOString(),
    updatedAt: row.updatedAt ?? row.createdAt ?? new Date().toISOString()
  };
}

async function attachGradesToSubmissions(submissions: PluginSubmissionRow[]): Promise<PluginGradeRow[]> {
  if (submissions.length === 0) return [];

  const submissionIds = submissions.map((s) => s.id);
  const exerciseIds = Array.from(new Set(submissions.map((s) => s.exerciseId)));

  const [answerRows, questionRows] = await Promise.all([
    db
      .select({
        submissionId: schema.questionAnswer.submissionId,
        questionId: schema.questionAnswer.questionId,
        point: schema.questionAnswer.point
      })
      .from(schema.questionAnswer)
      .where(inArray(schema.questionAnswer.submissionId, submissionIds)),
    db
      .select({
        id: schema.question.id,
        publicId: schema.question.name,
        exerciseId: schema.question.exerciseId,
        points: schema.question.points
      })
      .from(schema.question)
      .where(inArray(schema.question.exerciseId, exerciseIds))
  ]);

  const maxPointsByExercise = new Map<string, number>();
  const questionMaxPoints = new Map<number, number>();
  const questionPublicIds = new Map<number, string>();

  for (const question of questionRows) {
    const pts = Number(question.points ?? 0);
    questionMaxPoints.set(question.id, pts);
    if (question.publicId) {
      questionPublicIds.set(question.id, question.publicId);
    }
    maxPointsByExercise.set(question.exerciseId, (maxPointsByExercise.get(question.exerciseId) ?? 0) + pts);
  }

  const scoresBySubmission = new Map<string, PluginQuestionScoreRow[]>();
  for (const answer of answerRows) {
    if (!answer.submissionId) continue;
    const questionId = questionPublicIds.get(answer.questionId);
    if (!questionId) continue;

    const list = scoresBySubmission.get(answer.submissionId) ?? [];
    list.push({
      questionId,
      points: Number(answer.point ?? 0),
      maxPoints: questionMaxPoints.get(answer.questionId) ?? 0
    });
    scoresBySubmission.set(answer.submissionId, list);
  }

  return submissions.map((sub) => ({
    submissionId: sub.id,
    courseId: sub.courseId,
    exerciseId: sub.exerciseId,
    profileId: sub.profileId,
    total: sub.total,
    maxPoints: maxPointsByExercise.get(sub.exerciseId) ?? 0,
    gradingState: sub.gradingState,
    overallStatus: sub.overallStatus,
    gradedAt: sub.gradingState === 'completed' || sub.legacyStatusId === 3 ? sub.updatedAt : null,
    questionScores: scoresBySubmission.get(sub.id) ?? []
  }));
}

export async function getPluginGradesList(
  organizationId: string,
  actorId: string,
  accessScope: PluginHostedAccessScope,
  options?: { courseId?: string; exerciseId?: string; limit?: number; cursor?: string | null }
): Promise<{ items: PluginGradeRow[]; nextCursor: string | null }> {
  const submissionsPage = await getPluginSubmissionsList(organizationId, actorId, accessScope, options);
  const items = await attachGradesToSubmissions(submissionsPage.items);

  return {
    items,
    nextCursor: submissionsPage.nextCursor
  };
}

export async function getPluginGradeBySubmissionId(
  organizationId: string,
  submissionId: string,
  actorId: string,
  accessScope: PluginHostedAccessScope
): Promise<PluginGradeRow | null> {
  const submission = await getPluginSubmissionById(organizationId, submissionId, actorId, accessScope);
  if (!submission) return null;

  const [grade] = await attachGradesToSubmissions([submission]);

  return grade ?? null;
}

async function getCohortAggregateCounts(cohortIds: string[]) {
  if (cohortIds.length === 0) {
    return { courseCounts: new Map<string, number>(), memberCounts: new Map<string, number>() };
  }

  const [courseRows, memberRows] = await Promise.all([
    db
      .select({ cohortId: schema.cohortCourse.cohortId, total: count() })
      .from(schema.cohortCourse)
      .where(inArray(schema.cohortCourse.cohortId, cohortIds))
      .groupBy(schema.cohortCourse.cohortId),
    db
      .select({ cohortId: schema.cohortMember.cohortId, total: count() })
      .from(schema.cohortMember)
      .where(and(inArray(schema.cohortMember.cohortId, cohortIds), isNotNull(schema.cohortMember.profileId)))
      .groupBy(schema.cohortMember.cohortId)
  ]);

  const courseCounts = new Map<string, number>();
  for (const row of courseRows) {
    courseCounts.set(row.cohortId, Number(row.total));
  }

  const memberCounts = new Map<string, number>();
  for (const row of memberRows) {
    memberCounts.set(row.cohortId, Number(row.total));
  }

  return { courseCounts, memberCounts };
}

export async function getPluginCohortsList(
  organizationId: string,
  actorId: string,
  canReadAll: boolean,
  options?: { limit?: number; cursor?: string | null }
): Promise<{ items: PluginCohortMetadataRow[]; nextCursor: string | null }> {
  const limit = normalizeLimit(options?.limit);
  const conditions = [eq(schema.cohort.organizationId, organizationId)];

  if (!canReadAll) {
    conditions.push(
      sql<boolean>`exists (
        select 1 from "cohort_member" cm
        where cm.cohort_id = ${schema.cohort.id}
          and cm.profile_id = ${actorId}
      )`
    );
  }

  const parsedCursor = parseCompositeCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.cohort.createdAt, parsedCursor.timestamp),
        and(eq(schema.cohort.createdAt, parsedCursor.timestamp), lt(schema.cohort.id, parsedCursor.id))
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.cohort.id,
      name: schema.cohort.name,
      description: schema.cohort.description,
      coverImage: schema.cohort.coverImage,
      status: schema.cohort.status,
      createdAt: schema.cohort.createdAt,
      updatedAt: schema.cohort.updatedAt
    })
    .from(schema.cohort)
    .where(and(...conditions))
    .orderBy(desc(schema.cohort.createdAt), desc(schema.cohort.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeCompositeCursor(lastRow.createdAt, lastRow.id) : null;

  const { courseCounts, memberCounts } = await getCohortAggregateCounts(pageRows.map((row) => row.id));

  const items: PluginCohortMetadataRow[] = pageRows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    coverImage: row.coverImage ?? null,
    status: row.status,
    courseCount: courseCounts.get(row.id) ?? 0,
    memberCount: memberCounts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt
  }));

  return { items, nextCursor };
}

export async function getPluginCohortById(
  organizationId: string,
  cohortId: string,
  actorId: string,
  canReadAll: boolean
): Promise<PluginCohortMetadataRow | null> {
  const conditions = [eq(schema.cohort.id, cohortId), eq(schema.cohort.organizationId, organizationId)];

  if (!canReadAll) {
    conditions.push(
      sql<boolean>`exists (
        select 1 from "cohort_member" cm
        where cm.cohort_id = ${schema.cohort.id}
          and cm.profile_id = ${actorId}
      )`
    );
  }

  const [row] = await db
    .select({
      id: schema.cohort.id,
      name: schema.cohort.name,
      description: schema.cohort.description,
      coverImage: schema.cohort.coverImage,
      status: schema.cohort.status,
      createdAt: schema.cohort.createdAt,
      updatedAt: schema.cohort.updatedAt
    })
    .from(schema.cohort)
    .where(and(...conditions))
    .limit(1);

  if (!row) return null;

  const { courseCounts, memberCounts } = await getCohortAggregateCounts([row.id]);

  return {
    id: row.id,
    name: row.name,
    description: row.description ?? null,
    coverImage: row.coverImage ?? null,
    status: row.status,
    courseCount: courseCounts.get(row.id) ?? 0,
    memberCount: memberCounts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt
  };
}

export async function getPluginCohortMembersList(
  organizationId: string,
  cohortId: string,
  actorId: string,
  canReadAll: boolean,
  options?: { limit?: number; cursor?: string | null }
): Promise<{ items: PluginCohortMembershipRow[]; nextCursor: string | null } | null> {
  const cohort = await getPluginCohortById(organizationId, cohortId, actorId, canReadAll);
  if (!cohort) return null;

  const limit = normalizeLimit(options?.limit);
  const conditions = [eq(schema.cohortMember.cohortId, cohortId), isNotNull(schema.cohortMember.profileId)];

  if (!canReadAll) {
    conditions.push(eq(schema.cohortMember.profileId, actorId));
  }

  const parsedCursor = parseCompositeCursor(options?.cursor);
  if (parsedCursor) {
    conditions.push(
      or(
        lt(schema.cohortMember.createdAt, parsedCursor.timestamp),
        and(eq(schema.cohortMember.createdAt, parsedCursor.timestamp), lt(schema.cohortMember.id, parsedCursor.id))
      )!
    );
  }

  const rows = await db
    .select({
      id: schema.cohortMember.id,
      cohortId: schema.cohortMember.cohortId,
      profileId: schema.cohortMember.profileId,
      roleId: schema.cohortMember.roleId,
      createdAt: schema.cohortMember.createdAt,
      fullname: schema.profile.fullname,
      username: schema.profile.username,
      avatarUrl: schema.profile.avatarUrl
    })
    .from(schema.cohortMember)
    .innerJoin(schema.profile, eq(schema.cohortMember.profileId, schema.profile.id))
    .where(and(...conditions))
    .orderBy(desc(schema.cohortMember.createdAt), desc(schema.cohortMember.id))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const pageRows = hasMore ? rows.slice(0, limit) : rows;
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeCompositeCursor(lastRow.createdAt, lastRow.id) : null;

  const items: PluginCohortMembershipRow[] = pageRows
    .filter((row): row is typeof row & { profileId: string } => Boolean(row.profileId))
    .map((row) => ({
      id: row.id,
      cohortId: row.cohortId,
      profileId: row.profileId,
      displayName: resolveDisplayName(row.fullname, row.username),
      avatarUrl: row.avatarUrl ?? null,
      role: mapRoleId(row.roleId),
      joinedAt: row.createdAt
    }));

  return { items, nextCursor };
}

export async function getPluginAnalyticsSummary(
  organizationId: string,
  options?: { courseId?: string }
): Promise<PluginAnalyticsSummaryRow | null> {
  if (options?.courseId) {
    const [courseRow] = await db
      .select({
        id: schema.course.id,
        groupId: schema.course.groupId,
        status: schema.course.status,
        isPublished: schema.course.isPublished
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.course.id, options.courseId),
          eq(schema.group.organizationId, organizationId),
          eq(schema.course.isTemplate, false)
        )
      )
      .limit(1);

    if (!courseRow || !courseRow.groupId) return null;

    const [[learnerCountRow], [enrollmentStats], [submissionStats], [certStats]] = await Promise.all([
      db
        .select({ total: count() })
        .from(schema.groupmember)
        .where(
          and(
            eq(schema.groupmember.groupId, courseRow.groupId),
            eq(schema.groupmember.roleId, ROLE.STUDENT),
            isNotNull(schema.groupmember.profileId)
          )
        ),
      db
        .select({
          total: count(),
          completed: count(schema.groupmember.certificateEarnedAt)
        })
        .from(schema.groupmember)
        .where(and(eq(schema.groupmember.groupId, courseRow.groupId), isNotNull(schema.groupmember.profileId))),
      db
        .select({
          total: count(),
          graded: count(
            sql`case when ${schema.submission.gradingState} = 'completed' or ${schema.submission.statusId} = 3 then 1 end`
          )
        })
        .from(schema.submission)
        .where(eq(schema.submission.courseId, options.courseId)),
      db
        .select({ total: count() })
        .from(schema.courseCertificateIssue)
        .where(eq(schema.courseCertificateIssue.courseId, options.courseId))
    ]);

    return {
      organizationId,
      courseId: options.courseId,
      totalCourses: 1,
      publishedCourses: courseRow.status === 'ACTIVE' && courseRow.isPublished ? 1 : 0,
      totalLearners: Number(learnerCountRow?.total ?? 0),
      totalEnrollments: Number(enrollmentStats?.total ?? 0),
      completedEnrollments: Number(enrollmentStats?.completed ?? 0),
      totalSubmissions: Number(submissionStats?.total ?? 0),
      gradedSubmissions: Number(submissionStats?.graded ?? 0),
      totalCertificates: Number(certStats?.total ?? 0)
    };
  }

  const [[courseStats], [learnerStats], [enrollmentStats], [submissionStats], [certStats]] = await Promise.all([
    db
      .select({
        total: count(),
        published: count(sql`case when ${schema.course.status} = 'ACTIVE' and ${schema.course.isPublished} then 1 end`)
      })
      .from(schema.course)
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(eq(schema.group.organizationId, organizationId), eq(schema.course.isTemplate, false))),
    db
      .select({ total: count() })
      .from(schema.organizationmember)
      .where(
        and(
          eq(schema.organizationmember.organizationId, organizationId),
          eq(schema.organizationmember.status, 'ACTIVE'),
          eq(schema.organizationmember.roleId, ROLE.STUDENT),
          isNotNull(schema.organizationmember.profileId)
        )
      ),
    db
      .select({
        total: count(),
        completed: count(schema.groupmember.certificateEarnedAt)
      })
      .from(schema.groupmember)
      .innerJoin(schema.group, eq(schema.groupmember.groupId, schema.group.id))
      .innerJoin(schema.course, eq(schema.course.groupId, schema.group.id))
      .where(
        and(
          eq(schema.group.organizationId, organizationId),
          eq(schema.course.isTemplate, false),
          isNotNull(schema.groupmember.profileId)
        )
      ),
    db
      .select({
        total: count(),
        graded: count(
          sql`case when ${schema.submission.gradingState} = 'completed' or ${schema.submission.statusId} = 3 then 1 end`
        )
      })
      .from(schema.submission)
      .innerJoin(schema.course, eq(schema.submission.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(eq(schema.group.organizationId, organizationId), eq(schema.course.isTemplate, false))),
    db
      .select({ total: count() })
      .from(schema.courseCertificateIssue)
      .innerJoin(schema.course, eq(schema.courseCertificateIssue.courseId, schema.course.id))
      .innerJoin(schema.group, eq(schema.course.groupId, schema.group.id))
      .where(and(eq(schema.group.organizationId, organizationId), eq(schema.course.isTemplate, false)))
  ]);

  return {
    organizationId,
    courseId: null,
    totalCourses: Number(courseStats?.total ?? 0),
    publishedCourses: Number(courseStats?.published ?? 0),
    totalLearners: Number(learnerStats?.total ?? 0),
    totalEnrollments: Number(enrollmentStats?.total ?? 0),
    completedEnrollments: Number(enrollmentStats?.completed ?? 0),
    totalSubmissions: Number(submissionStats?.total ?? 0),
    gradedSubmissions: Number(submissionStats?.graded ?? 0),
    totalCertificates: Number(certStats?.total ?? 0)
  };
}
