import * as z from 'zod';

import { type DbOrTxClient, db } from '@cio/db/drizzle';
import {
  createOrganizationInviteAudits,
  createOrganizationMembers,
  getOrganizationById,
  getOrganizationMembersByNormalizedEmails,
  lockOrganizationForUpdate,
  lockOrganizationMemberEmail
} from '@cio/db/queries/organization';
import { getEnrollOnlyInLearningPathCourses, getOrgCourseGroups } from '@cio/db/queries/course/course';
import { addCourseMember } from '@cio/db/queries/course/people';
import { getCohortsByOrg } from '@cio/db/queries/cohort';
import { getOrgLearningPathsByIds, grantCourseAccess } from '@cio/db/queries/learning-path';
import type { TGroupmember, TOrganizationInvite } from '@cio/db/types';
import { buildEmailBranding, buildEmailFromName } from '@cio/email';
import { ROLE } from '@cio/utils/constants';
import {
  parseCohortIdsFromInviteMetadata,
  parseCourseIdsFromInviteMetadata,
  parsePathIdsFromInviteMetadata
} from '@cio/utils/functions/invite-metadata';

import { buildOrgInviteLink, getDashboardBaseUrl } from '../../config/dashboard-url';
import { type TJoinTransaction, runSideEffects } from '../../utils/join-transaction';
import { invalidateOrgStats } from '../../utils/redis/org-stats-cache';
import { EMAIL_FANOUT_CONCURRENCY, mapWithConcurrency } from '../learning-path/fanout';
import {
  ensureBulkComplianceRecords,
  getStudentSeatUsage,
  notifyRunStudentMilestone
} from '../learning-path/bulk-enroll';
import { getInviteExpiryLabel, normalizeInviteEmails } from '../learning-path/path-invite-utils';
import { enqueueWorkerTemplateEmail } from '../learning-path/template-email';
import {
  getStaffInvitedEmails,
  listIssuedStudentOrgInvites,
  recordSupersedeAudits,
  supersedeStudentOrgInvites,
  type TSupersedeStudentOrgInvitesResult
} from '../organization/supersede-invites';
import {
  type StudentSeatCandidate,
  StudentCapacityError,
  checkStudentCapacity
} from '../organization/student-capacity';
import {
  buildMemberSource,
  emitCourseMemberAddedWebhookEvent,
  emitCourseWebhookEvent,
  emitOrganizationMemberWebhookEvent
} from '../webhook/emit';

/**
 * Enrolls students into one course by email, in chunks, for the data migration launch. Worker-safe, so it lives in
 * core. Mirrors the course audience import: joined students of the organization are added directly, unknown emails
 * become pending members with an organization invite carrying the course, and staff and archived members are
 * refused. Each chunk is one transaction that checks the seats it needs under the organization lock; a chunk that
 * would go over the limit fails as a whole, and later chunks are still tried. A course refused after a chunk committed
 * fails only the students not yet enrolled. Webhooks and emails go out after each chunk commits, each behind its own
 * switch. With `sendEmail: false` invited students are never told; they find the course when they next join, and a
 * single live invite gets the course added in place so its link keeps working.
 */

export class CourseBulkEnrollError extends Error {
  constructor(
    readonly code: 'COURSE_NOT_FOUND' | 'PATH_ONLY_COURSE',
    message: string
  ) {
    super(message);
    this.name = 'CourseBulkEnrollError';
  }
}

export type TCourseBulkEnrollFailureReason =
  | 'INVALID_EMAIL'
  | 'STAFF'
  | 'ARCHIVED'
  | 'STAFF_INVITE'
  | 'QUOTA_EXCEEDED'
  | 'CHUNK_FAILED'
  | CourseBulkEnrollError['code'];

export type TCourseBulkEnrollResult =
  | { email: string; status: 'enrolled' | 'already_enrolled'; profileId: string; groupmemberId: string }
  | { email: string; status: 'invited' | 'already_invited'; inviteId: string }
  | { email: string; status: 'failed'; reason: TCourseBulkEnrollFailureReason };

export type TCourseBulkEnrollOutcome = {
  requested: number;
  enrolled: number;
  alreadyEnrolled: number;
  invited: number;
  alreadyInvited: number;
  failed: number;
  results: TCourseBulkEnrollResult[];
};

export type TCourseBulkEnrollInput = {
  organizationId: string;
  actorProfileId: string;
  courseId: string;
  emails: string[];
  /** Names for new invites, by normalized email. */
  fullnamesByEmail?: Map<string, string>;
  chunkSize: number;
  sendEmail: boolean;
  sendWebhooks: boolean;
  memberSource?: { apiKeyId?: string | null; oauthClientId?: string | null };
  /**
   * Runs inside each chunk's transaction with that chunk's settled rows and its index, so the caller's own rows commit
   * with them. Effects queued on `join.sideEffects` run only after that chunk commits.
   */
  inChunk?: (join: TJoinTransaction, results: TCourseBulkEnrollResult[], chunkIndex: number) => Promise<void>;
};

type TCourse = { courseId: string; groupId: string; courseTitle: string | null; welcomeEmailMessage: string | null };

type TChunkCommit = {
  results: TCourseBulkEnrollResult[];
  addedMembers: TGroupmember[];
  createdOrgMembers: Awaited<ReturnType<typeof createOrganizationMembers>>;
  invites: TSupersedeStudentOrgInvitesResult | null;
  renewedInvites: number;
  sideEffects: TJoinTransaction['sideEffects'];
};

const ZEmail = z.string().email();

/** Logs without the error message: query errors carry their parameters, which include student emails. */
function logFailure(step: string, courseId: string, error: unknown) {
  const code =
    (error as { code?: unknown; cause?: { code?: unknown } } | null)?.cause?.code ??
    (error as { code?: unknown } | null)?.code;
  console.error(`runCourseBulkEnroll ${step}`, {
    courseId,
    name: error instanceof Error ? error.name : typeof error,
    code
  });
}

async function getCourseInOrganization(organizationId: string, courseId: string, client: DbOrTxClient) {
  const [course] = await getOrgCourseGroups(organizationId, [courseId], client);
  if (!course?.groupId) {
    throw new CourseBulkEnrollError('COURSE_NOT_FOUND', 'Course not found');
  }

  const pathOnly = await getEnrollOnlyInLearningPathCourses([courseId], client);
  if (pathOnly.length > 0) {
    throw new CourseBulkEnrollError('PATH_ONLY_COURSE', 'This course can only be joined through a learning path');
  }

  return { ...course, groupId: course.groupId } satisfies TCourse;
}

async function enrollChunk(input: TCourseBulkEnrollInput, emails: string[], chunkIndex: number): Promise<TChunkCommit> {
  const { organizationId, actorProfileId, courseId } = input;

  return db.transaction(async (tx) => {
    await getCourseInOrganization(organizationId, courseId, tx);

    await lockOrganizationForUpdate(organizationId, tx);
    for (const email of [...emails].sort()) {
      await lockOrganizationMemberEmail(tx, organizationId, email);
    }

    const members = await getOrganizationMembersByNormalizedEmails(organizationId, emails, tx);
    const memberByEmail = new Map(members.map((member) => [member.normalizedEmail, member]));
    const staffInvited = await getStaffInvitedEmails(organizationId, emails, tx);

    const results: TCourseBulkEnrollResult[] = [];
    const direct: { email: string; profileId: string }[] = [];
    const newEmails: string[] = [];
    const pendingEmails: string[] = [];
    const lapsedEmails = new Set<string>();
    const seatCandidates: StudentSeatCandidate[] = [];

    for (const email of emails) {
      const member = memberByEmail.get(email);

      if (!member) {
        if (staffInvited.has(email)) {
          results.push({ email, status: 'failed', reason: 'STAFF_INVITE' });
        } else {
          newEmails.push(email);
          seatCandidates.push({ email });
        }
      } else if (member.roleId !== ROLE.STUDENT) {
        results.push({ email, status: 'failed', reason: 'STAFF' });
      } else if (member.status === 'ARCHIVED') {
        results.push({ email, status: 'failed', reason: 'ARCHIVED' });
      } else if (member.profileId) {
        direct.push({ email, profileId: member.profileId });
      } else {
        pendingEmails.push(email);
        if (member.hasLapsedInvite) {
          lapsedEmails.add(email);
          seatCandidates.push({ email });
        }
      }
    }

    await checkStudentCapacity(organizationId, seatCandidates, tx);

    const addedMembers: TGroupmember[] = [];
    for (const { email, profileId } of direct) {
      const { member, created } = await addCourseMember(courseId, { profileId, roleId: ROLE.STUDENT, email }, tx);

      if (created) {
        await grantCourseAccess(
          { groupmemberId: member.id, courseId, profileId, source: 'MIGRATION', grantedByProfileId: actorProfileId },
          tx
        );
        addedMembers.push(member);
      }

      results.push({ email, status: created ? 'enrolled' : 'already_enrolled', profileId, groupmemberId: member.id });
    }

    const createdOrgMembers = await createOrganizationMembers(
      newEmails.map((email) => ({ organizationId, email, roleId: ROLE.STUDENT, verified: false })),
      tx
    );

    let invites: TSupersedeStudentOrgInvitesResult | null = null;
    let renewedInvites = 0;
    const inviteEmails = [...newEmails, ...pendingEmails];
    if (inviteEmails.length > 0) {
      invites = await supersedeStudentOrgInvites(tx, {
        orgId: organizationId,
        emails: inviteEmails,
        courseIds: [courseId],
        invitedByProfileId: actorProfileId,
        fullnamesByEmail: input.fullnamesByEmail,
        source: 'MIGRATION',
        migrationCourseIds: [courseId],
        reissue: input.sendEmail ? 'when-changed' : 'expand'
      });
      await recordSupersedeAudits(tx, { orgId: organizationId, actorProfileId }, invites);

      const unchanged = new Set(invites.unchanged.map((invite) => invite.id));
      for (const email of inviteEmails) {
        const invite = invites.inviteByEmail.get(email);
        if (invite && lapsedEmails.has(email) && !unchanged.has(invite.id)) renewedInvites += 1;
        results.push(
          invite
            ? { email, status: unchanged.has(invite.id) ? 'already_invited' : 'invited', inviteId: invite.id }
            : { email, status: 'failed', reason: 'STAFF_INVITE' }
        );
      }
    }

    const sideEffects: TJoinTransaction['sideEffects'] = [];
    await input.inChunk?.({ tx, sideEffects }, results, chunkIndex);

    return { results, addedMembers, createdOrgMembers, invites, renewedInvites, sideEffects };
  });
}

async function emitChunkWebhooks(input: TCourseBulkEnrollInput, chunk: TChunkCommit) {
  const { organizationId, actorProfileId, courseId } = input;
  const source = buildMemberSource('import', input.memberSource);

  for (const member of chunk.addedMembers) {
    await emitCourseMemberAddedWebhookEvent(courseId, member, { source, actorProfileId });
  }

  for (const member of chunk.createdOrgMembers) {
    await emitOrganizationMemberWebhookEvent('organization.member.added', organizationId, member, actorProfileId);
  }

  for (const [email, courseIds] of chunk.invites?.addedCourseIdsByEmail ?? []) {
    const invite = chunk.invites?.inviteByEmail.get(email);
    if (!invite || !courseIds.includes(courseId)) continue;

    await emitCourseWebhookEvent(courseId, 'course.invite.created', {
      inviteId: invite.id,
      inviteLinkId: null,
      email,
      actorProfileId
    });
  }
}

async function resolveInviteLabels(organizationId: string, invites: TOrganizationInvite[]) {
  const unique = (ids: string[]) => [...new Set(ids)];
  const courseIds = unique(invites.flatMap((invite) => parseCourseIdsFromInviteMetadata(invite.metadata)));
  const cohortIds = unique(invites.flatMap((invite) => parseCohortIdsFromInviteMetadata(invite.metadata)));
  const pathIds = unique(invites.flatMap((invite) => parsePathIdsFromInviteMetadata(invite.metadata)));

  const [courses, cohorts, paths] = await Promise.all([
    getOrgCourseGroups(organizationId, courseIds),
    cohortIds.length > 0 ? getCohortsByOrg(organizationId, cohortIds) : [],
    getOrgLearningPathsByIds(organizationId, pathIds)
  ]);

  const names = new Map<string, string>();
  for (const course of courses) if (course.courseTitle) names.set(course.courseId, course.courseTitle);
  for (const cohort of cohorts) if (cohort.name) names.set(cohort.id, cohort.name);
  for (const path of paths) if (path.name) names.set(path.id, path.name);

  return (invite: TOrganizationInvite) => {
    const labels = [
      ...parseCourseIdsFromInviteMetadata(invite.metadata),
      ...parseCohortIdsFromInviteMetadata(invite.metadata),
      ...parsePathIdsFromInviteMetadata(invite.metadata)
    ].flatMap((id) => names.get(id) ?? []);

    return labels.length > 0 ? labels.join(', ') : undefined;
  };
}

async function sendChunkEmails(
  input: TCourseBulkEnrollInput,
  organization: NonNullable<Awaited<ReturnType<typeof getOrganizationById>>>,
  course: TCourse,
  chunk: TChunkCommit
) {
  const { organizationId, actorProfileId, courseId } = input;
  const branding = buildEmailBranding(organization);
  const from = buildEmailFromName(`${organization.name} (via ClassroomIO.com)`);
  const addedIds = new Set(chunk.addedMembers.map((member) => member.id));
  const welcomes = chunk.results.flatMap((result) =>
    result.status === 'enrolled' && addedIds.has(result.groupmemberId) ? [result] : []
  );

  await mapWithConcurrency(welcomes, EMAIL_FANOUT_CONCURRENCY, async (result) => {
    await enqueueWorkerTemplateEmail('studentCourseWelcome', {
      to: result.email,
      fields: {
        orgName: organization.name,
        courseName: course.courseTitle || 'Course',
        loginUrl: getDashboardBaseUrl(organization),
        customMessage: course.welcomeEmailMessage ?? undefined,
        branding
      },
      from,
      idempotencyKey: `audience-course-welcome:${course.groupId}:${result.profileId}`,
      preference: { organizationId, recipientProfileId: result.profileId }
    }).catch((error) => logFailure('welcome email error', courseId, error));
  });

  if (!chunk.invites) return;

  const issued = listIssuedStudentOrgInvites(chunk.invites);
  if (issued.length === 0) return;

  const inviteById = new Map(chunk.invites.created.map((invite) => [invite.id, invite]));
  const labelFor = await resolveInviteLabels(organizationId, chunk.invites.created);

  await mapWithConcurrency(issued, EMAIL_FANOUT_CONCURRENCY, async (invite) => {
    const row = inviteById.get(invite.inviteId);
    const sent = await enqueueWorkerTemplateEmail('studentOrgInvite', {
      to: invite.email,
      fields: {
        email: invite.email,
        orgName: organization.name,
        inviteLink: buildOrgInviteLink(invite.token, organization),
        expiresAt: getInviteExpiryLabel(invite.expiresAt),
        courseNames: row ? labelFor(row) : undefined,
        branding
      },
      from,
      idempotencyKey: `student-org-invite:${invite.inviteId}`
    }).catch(() => false);

    await createOrganizationInviteAudits([
      {
        inviteId: invite.inviteId,
        organizationId,
        eventType: sent ? ('EMAIL_SENT' as const) : ('EMAIL_FAILED' as const),
        actorProfileId,
        targetEmail: invite.email,
        ipAddress: null,
        userAgent: null,
        metadata: sent ? {} : { error: 'enqueue failed' }
      }
    ]).catch((error) => logFailure('invite audit error', courseId, error));
  });
}

export async function runCourseBulkEnroll(input: TCourseBulkEnrollInput): Promise<TCourseBulkEnrollOutcome> {
  const { organizationId, courseId } = input;
  const chunkSize = Math.max(1, input.chunkSize);

  const organization = await getOrganizationById(organizationId);
  if (!organization) {
    throw new CourseBulkEnrollError('COURSE_NOT_FOUND', 'Organization not found');
  }

  const course = await getCourseInOrganization(organizationId, courseId, db);
  const seatsBefore = await getStudentSeatUsage(organizationId);

  const results: TCourseBulkEnrollResult[] = [];
  const valid: string[] = [];
  for (const email of normalizeInviteEmails(input.emails)) {
    if (ZEmail.safeParse(email).success) valid.push(email);
    else results.push({ email, status: 'failed', reason: 'INVALID_EMAIL' });
  }

  let committed = false;
  let changedSeats = false;

  for (let index = 0; index < valid.length; index += chunkSize) {
    const emails = valid.slice(index, index + chunkSize);

    let chunk: TChunkCommit;
    try {
      chunk = await enrollChunk(input, emails, index / chunkSize);
    } catch (error) {
      if (error instanceof CourseBulkEnrollError) {
        if (!committed) throw error;
        results.push(...valid.slice(index).map((email) => ({ email, status: 'failed' as const, reason: error.code })));
        break;
      }

      const reason: TCourseBulkEnrollFailureReason =
        error instanceof StudentCapacityError ? 'QUOTA_EXCEEDED' : 'CHUNK_FAILED';
      if (reason === 'CHUNK_FAILED') logFailure('chunk failed', courseId, error);

      results.push(...emails.map((email) => ({ email, status: 'failed' as const, reason })));
      continue;
    }

    committed = true;
    results.push(...chunk.results);
    await runSideEffects(chunk.sideEffects);
    if (chunk.addedMembers.length > 0 || chunk.createdOrgMembers.length > 0 || chunk.renewedInvites > 0) {
      changedSeats = true;
    }

    if (input.sendWebhooks) {
      await emitChunkWebhooks(input, chunk).catch((error) => logFailure('webhook error', courseId, error));
    }

    if (input.sendEmail) {
      await sendChunkEmails(input, organization, course, chunk).catch((error) =>
        logFailure('email error', courseId, error)
      );
    }
  }

  const courseProfileIds = results.flatMap((result) =>
    result.status === 'enrolled' || result.status === 'already_enrolled' ? [result.profileId] : []
  );

  if (changedSeats) {
    void invalidateOrgStats(organizationId).catch(() => {});
    await notifyRunStudentMilestone(organizationId, seatsBefore);
  }

  if (courseProfileIds.length > 0) {
    await ensureBulkComplianceRecords([courseId], courseProfileIds).catch((error) =>
      logFailure('compliance error', courseId, error)
    );
  }

  const count = (status: TCourseBulkEnrollResult['status']) => results.filter((r) => r.status === status).length;

  return {
    requested: results.length,
    enrolled: count('enrolled'),
    alreadyEnrolled: count('already_enrolled'),
    invited: count('invited'),
    alreadyInvited: count('already_invited'),
    failed: count('failed'),
    results
  };
}
