import type { TOrganizationmember } from '@cio/db/types';
import {
  countInviteDistinctPreviewIps,
  createCourseInvite,
  createCourseInviteAudit,
  createCourseInviteAudits,
  createCourseInvites,
  createEnrollmentInviteIfAbsent,
  getCourseInviteById,
  getCourseInviteByTokenHash,
  getPaginatedCourseInvites,
  listCourseInviteAudit,
  listCourseInviteAuditStats,
  listCourseInviteAuditStatsForInvites,
  listCourseInvites,
  optimisticIncrementCourseInviteUsedCount,
  revokeCourseInvite,
  selectCourseInviteAcceptBundleByInviteId,
  selectCourseInviteAcceptBundleByTokenHash
} from '@cio/db/queries/course/invite';
import type { TCourseInviteAcceptBundle, TCourseInviteListItem } from '@cio/db/queries/course/invite';
import { createOrganizationMember, getOrganizationMemberIdByOrgAndProfile } from '@cio/db/queries/organization';
import { addGroupMember, getGroupMemberByGroupAndProfile } from '@cio/db/queries/group';
import {
  createCohortCourseGroup,
  getCohortCourseLink,
  getCohortCourseLinkById,
  insertCohortMemberIfAbsent
} from '@cio/db/queries/cohort';
import {
  getCourseById,
  getCourseWithOrgData,
  getCourseWithRelations,
  isCourseSlugTaken,
  updateCourseSlug
} from '@cio/db/queries/course';

import { AppError, ErrorCodes } from '@api/utils/errors';
import { isSelfEnrollmentAllowed } from '@cio/utils/functions';
import { ROLE } from '@cio/utils/constants';
import { isCoursePaid } from '@cio/utils/validation/course';
import type { TCreateCourseInvite } from '@cio/utils/validation/course/invite';
import type { TCourseInvite, TNewCourseInvite, TNewCourseInviteAudit } from '@db/types';
import crypto from 'node:crypto';
import { getDashboardBaseUrl } from '@cio/core/config/dashboard-url';
import { invalidateOrgStats } from '@cio/core/utils/redis/org-stats-cache';
import {
  buildMemberSource,
  emitCourseMemberAddedWebhookEvent,
  emitCourseWebhookEvent,
  emitOrganizationMemberWebhookEvent
} from '@cio/core/services/webhook/emit';
import { getCourseTeachers } from '@cio/db/queries/course/people';
import { getProfileById } from '@cio/db/queries/auth';
import { buildEmailFromName, buildEmailBranding, type EmailBranding } from '@cio/email';
import { enqueueTransactionalEmail, enqueueTransactionalEmails } from '@api/services/jobs';
import { getProfileByEmail, markUserAndProfileEmailVerified } from '@cio/db/queries/auth';
import { generateSlug } from '@cio/utils/functions';
import { ensureComplianceEnrollmentRecordsForProfiles } from './compliance';
import { recordDirectCourseGrant } from './enrollment-grants';
import { grantCourseAccess } from '@cio/db/queries/learning-path';
import { assertCourseNotPathOnly } from './path-gate';
import { assertStudentCapacityOrThrow, notifyStudentMilestone } from '../organization/student-limit';
import type { StudentMilestoneNotification } from '../organization/student-limit';
import { getWelcomeSessionIcs } from './session-invite';
import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { trackServerEvent, SERVER_EVENTS } from '@cio/tracking';
import type { TEventSource } from '@cio/core/services/posthog';
import { captureLearnerInvited, captureLearnersEnrolled } from '@api/services/product-events';

/**
 * Minimal org-url bundle threaded through invite/email paths so every URL
 * we generate respects the org's verified custom domain.
 */
type OrgUrlInfo = {
  siteName: string | null;
  customDomain: string | null;
  isCustomDomainVerified: boolean | null;
};

type InviteStatus = 'ACTIVE' | 'EXPIRED' | 'USED_UP' | 'REVOKED';
type InvitePreset = 'ONE_TIME_24H' | 'MULTI_USE_7D' | 'MULTI_USE_30D' | 'CUSTOM';

const PRESET_CONFIG: Record<Exclude<InvitePreset, 'CUSTOM'>, { expiresInMs: number; maxUses: number }> = {
  ONE_TIME_24H: { expiresInMs: 24 * 60 * 60 * 1000, maxUses: 1 },
  MULTI_USE_7D: { expiresInMs: 7 * 24 * 60 * 60 * 1000, maxUses: 50 },
  MULTI_USE_30D: { expiresInMs: 30 * 24 * 60 * 60 * 1000, maxUses: 1000 }
};

const DOMAIN_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/i;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ANOMALY_WINDOW_MINUTES = 60;
const MAX_PREVIEW_IP_DIVERSITY = 25;

async function generateUniqueCourseSlug(baseSlug: string): Promise<string> {
  let suffix = 0;
  let candidate = baseSlug;

  while (true) {
    const taken = await isCourseSlugTaken(candidate);

    if (!taken) {
      return candidate;
    }

    suffix += 1;
    candidate = `${baseSlug}-${suffix}`;
  }
}

async function ensureCourseSlug(courseId: string, title: string | null | undefined): Promise<string> {
  const baseSlug = generateSlug(title, { fallback: 'course' });
  const uniqueSlug = await generateUniqueCourseSlug(baseSlug);

  const updated = await updateCourseSlug(courseId, uniqueSlug);

  return updated?.slug ?? uniqueSlug;
}

interface TInviteRequestContext {
  ipAddress?: string | null;
  userAgent?: string | null;
}

interface TAuthUser {
  id: string;
  email?: string | null;
  emailVerified?: boolean | null;
}

function normalizeEmails(emails: string[] | undefined): string[] | null {
  if (!emails || emails.length === 0) {
    return null;
  }

  const normalized = [...new Set(emails.map((email) => email.toLowerCase().trim()).filter(Boolean))];
  return normalized.length > 0 ? normalized : null;
}

function normalizeDomains(domains: string[] | undefined): string[] | null {
  if (!domains || domains.length === 0) {
    return null;
  }

  const normalized = [
    ...new Set(domains.map((domain) => domain.toLowerCase().replace(/^@/, '').trim()).filter(Boolean))
  ];
  if (normalized.some((domain) => !DOMAIN_REGEX.test(domain))) {
    throw new AppError('One or more allowed domains are invalid', ErrorCodes.VALIDATION_ERROR, 400, 'allowedDomains');
  }

  return normalized.length > 0 ? normalized : null;
}

function parseRecipientCsv(recipientCsv: string | undefined): string[] {
  if (!recipientCsv) {
    return [];
  }

  return recipientCsv
    .split(/[\n,;\t ]+/g)
    .map((value) => value.trim())
    .filter(Boolean);
}

function getNormalizedRecipients(
  recipientEmails: string[] | undefined,
  recipientCsv: string | undefined
): {
  valid: string[];
  invalid: string[];
  duplicates: string[];
} {
  const combined = [...(recipientEmails || []), ...parseRecipientCsv(recipientCsv)];
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  const duplicates: string[] = [];

  for (const recipient of combined) {
    const normalized = recipient.toLowerCase().trim();
    if (!normalized) {
      continue;
    }

    if (!EMAIL_REGEX.test(normalized)) {
      invalid.push(normalized);
      continue;
    }

    if (seen.has(normalized)) {
      duplicates.push(normalized);
      continue;
    }

    seen.add(normalized);
    valid.push(normalized);
  }

  return { valid, invalid, duplicates };
}

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function getInviteStatus(invite: {
  isRevoked: boolean;
  expiresAt: string;
  usedCount: number;
  maxUses: number;
}): InviteStatus {
  if (invite.isRevoked) {
    return 'REVOKED';
  }

  if (new Date(invite.expiresAt).getTime() <= Date.now()) {
    return 'EXPIRED';
  }

  if (invite.usedCount >= invite.maxUses) {
    return 'USED_UP';
  }

  return 'ACTIVE';
}

/**
 * Builds the course enroll URL for invite links (emails, etc.). Respects the
 * org's verified custom domain when present, otherwise falls back to the
 * tenant subdomain.
 */
export function buildEnrollLink(courseSlug: string, token: string, org?: OrgUrlInfo | null): string {
  const base = getDashboardBaseUrl(org ?? undefined);
  return `${base}/course/${encodeURIComponent(courseSlug)}/enroll?invite_token=${encodeURIComponent(token)}`;
}

function getEmailDomain(email: string): string {
  const [, domain = ''] = email.toLowerCase().split('@');
  return domain;
}

function isEmailAllowedByInvite(
  invite: { allowedEmails: string[] | null; allowedDomains: string[] | null },
  email: string
) {
  const normalizedEmail = email.toLowerCase().trim();
  const allowedEmails = invite.allowedEmails?.map((allowed) => allowed.toLowerCase()) ?? [];
  const allowedDomains = invite.allowedDomains?.map((domain) => domain.toLowerCase()) ?? [];

  if (allowedEmails.length > 0 && !allowedEmails.includes(normalizedEmail)) {
    return false;
  }

  return allowedDomains.length === 0 || allowedDomains.includes(getEmailDomain(normalizedEmail));
}

/**
 * True when the token is an active course invite of the organization and its email restrictions admit the email.
 * Never throws; lookup failures count as not allowed.
 */
export async function canSignUpWithCourseInvite(organizationId: string, token: string, email: string) {
  try {
    const data = await getCourseInviteByTokenHash(hashToken(token));

    if (!data || data.organization.id !== organizationId) {
      return false;
    }

    if (getInviteStatus(data.invite) !== 'ACTIVE') {
      return false;
    }

    return isEmailAllowedByInvite(data.invite, email);
  } catch (error) {
    console.error('canSignUpWithCourseInvite error:', error);
    return false;
  }
}

function getExpiryLabel(expiresAtIso: string): string {
  return new Date(expiresAtIso).toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC'
  });
}

type TInvitePolicy = { expiresAt: string; maxUses: number; cohortCourseId?: string | null };

function resolveInvitePolicy(data: TCreateCourseInvite): TInvitePolicy {
  const hasCustomInputs = Boolean(data.expiresAt || data.maxUses);
  const preset = (data.preset || 'MULTI_USE_30D') as InvitePreset;

  if (preset !== 'CUSTOM' && !hasCustomInputs) {
    const config = PRESET_CONFIG[preset as keyof typeof PRESET_CONFIG];
    const expiresAt = new Date(Date.now() + config.expiresInMs).toISOString();
    return {
      expiresAt,
      maxUses: config.maxUses
    };
  }

  const expiresAtMs = data.expiresAt
    ? new Date(data.expiresAt).getTime()
    : Date.now() + PRESET_CONFIG.MULTI_USE_30D.expiresInMs;
  if (Number.isNaN(expiresAtMs)) {
    throw new AppError('Invalid invite expiry date', ErrorCodes.VALIDATION_ERROR, 400, 'expiresAt');
  }
  if (expiresAtMs <= Date.now()) {
    throw new AppError('Invite expiry must be in the future', ErrorCodes.VALIDATION_ERROR, 400, 'expiresAt');
  }

  const maxUses = data.maxUses ?? 1;
  if (maxUses < 1 || maxUses > 1000) {
    throw new AppError('Invite max uses must be between 1 and 1000', ErrorCodes.VALIDATION_ERROR, 400, 'maxUses');
  }

  return {
    expiresAt: new Date(expiresAtMs).toISOString(),
    maxUses
  };
}

function toInviteResponse(
  invite: {
    id: string;
    courseId: string;
    roleId: number;
    expiresAt: string;
    maxUses: number;
    usedCount: number;
    allowedEmails: string[] | null;
    allowedDomains: string[] | null;
    createdAt: string;
    isRevoked: boolean;
  } & {
    inviteLink: string;
  }
) {
  return {
    id: invite.id,
    courseId: invite.courseId,
    roleId: invite.roleId,
    expiresAt: invite.expiresAt,
    maxUses: invite.maxUses,
    usedCount: invite.usedCount,
    allowedEmails: invite.allowedEmails,
    allowedDomains: invite.allowedDomains,
    createdAt: invite.createdAt,
    inviteLink: invite.inviteLink,
    status: getInviteStatus(invite)
  };
}

const COURSE_INVITE_WEBHOOK_EVENTS: Partial<
  Record<
    TNewCourseInviteAudit['eventType'],
    'course.invite.created' | 'course.invite.accepted' | 'course.invite.revoked'
  >
> = {
  CREATED: 'course.invite.created',
  ACCEPTED: 'course.invite.accepted',
  REVOKED: 'course.invite.revoked'
};

type TInviteAuditContext = {
  actorProfileId?: string | null;
  targetEmail?: string | null;
  ipAddress?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown>;
  deferWebhook?: boolean;
};

async function emitInviteWebhook(
  inviteId: string,
  courseId: string,
  eventType: TNewCourseInviteAudit['eventType'],
  context: Pick<TInviteAuditContext, 'actorProfileId' | 'targetEmail'>
) {
  const webhookEventType = COURSE_INVITE_WEBHOOK_EVENTS[eventType];

  if (!webhookEventType) return;

  await emitCourseWebhookEvent(courseId, webhookEventType, {
    inviteId,
    inviteLinkId: null,
    email: context.targetEmail ?? null,
    actorProfileId: context.actorProfileId ?? null
  });
}

async function recordInviteAudit(
  inviteId: string,
  courseId: string,
  eventType: TNewCourseInviteAudit['eventType'],
  context: TInviteAuditContext = {}
) {
  await createCourseInviteAudit({
    inviteId,
    courseId,
    eventType,
    actorProfileId: context.actorProfileId ?? null,
    targetEmail: context.targetEmail ?? null,
    ipAddress: context.ipAddress ?? null,
    userAgent: context.userAgent ?? null,
    metadata: context.metadata ?? {}
  });

  if (context.deferWebhook) return;

  await emitInviteWebhook(inviteId, courseId, eventType, context);
}

function newStudentInvite(
  courseId: string,
  createdByProfileId: string,
  policy: TInvitePolicy,
  allowedEmails: string[] | null,
  allowedDomains: string[] | null,
  metadata: Record<string, unknown> | undefined
): { token: string; values: TNewCourseInvite } {
  const token = generateToken();
  const values: TNewCourseInvite = {
    courseId,
    roleId: ROLE.STUDENT,
    tokenHash: hashToken(token),
    createdByProfileId,
    expiresAt: policy.expiresAt,
    maxUses: policy.maxUses,
    usedCount: 0,
    isRevoked: false,
    allowedEmails,
    allowedDomains,
    metadata: metadata || {},
    cohortCourseId: policy.cohortCourseId ?? null
  };

  return { token, values };
}

async function recordCreatedInvite(
  created: TCourseInvite,
  token: string,
  createdByProfileId: string,
  targetEmail: string | null,
  courseSlug: string,
  org: OrgUrlInfo
): Promise<TCourseInviteWithLink> {
  await recordInviteAudit(created.id, created.courseId, 'CREATED', {
    actorProfileId: createdByProfileId,
    targetEmail,
    metadata: {
      maxUses: created.maxUses,
      expiresAt: created.expiresAt
    }
  });

  return {
    ...created,
    inviteLink: buildEnrollLink(courseSlug, token, org)
  };
}

async function createSingleInvite(
  courseId: string,
  createdByProfileId: string,
  policy: TInvitePolicy,
  allowedEmails: string[] | null,
  allowedDomains: string[] | null,
  metadata: Record<string, unknown> | undefined,
  targetEmail: string | null,
  courseSlug: string,
  org: OrgUrlInfo
) {
  const { token, values } = newStudentInvite(
    courseId,
    createdByProfileId,
    policy,
    allowedEmails,
    allowedDomains,
    metadata
  );
  const created = await createCourseInvite(values);

  return recordCreatedInvite(created, token, createdByProfileId, targetEmail, courseSlug, org);
}

async function sendStudentJoinEmails(input: {
  courseId: string;
  courseName: string;
  orgName: string;
  organizationId: string;
  org: OrgUrlInfo;
  branding: EmailBranding;
  studentId: string;
  studentEmail: string;
  welcomeEmailMessage?: string | null;
  cohortCourseId?: string | null;
}) {
  try {
    const loginUrl = getDashboardBaseUrl(input.org);
    const ics = await getWelcomeSessionIcs(input.courseId, input.cohortCourseId);
    await enqueueTransactionalEmail('studentCourseWelcome', {
      to: input.studentEmail,
      fields: {
        orgName: input.orgName,
        courseName: input.courseName,
        loginUrl,
        customMessage: input.welcomeEmailMessage ?? undefined,
        branding: input.branding
      },
      from: buildEmailFromName(`${input.orgName} (via ClassroomIO.com)`),
      idempotencyKey: `course-welcome:${input.courseId}:${input.studentId}`,
      ics,
      preference: { organizationId: input.organizationId, recipientProfileId: input.studentId }
    });
  } catch (error) {
    console.error('Failed to enqueue student welcome email:', error);
  }

  try {
    const teachers = await getCourseTeachers({ courseId: input.courseId });
    if (teachers.length === 0) {
      return;
    }

    const studentProfile = await getProfileById(input.studentId);
    const studentName = studentProfile?.fullname || input.studentEmail;

    const teacherEmails = teachers.map((teacher) => teacher.email).filter((email): email is string => !!email);

    if (teacherEmails.length === 0) return;

    await enqueueTransactionalEmail('teacherStudentJoined', {
      to: teacherEmails,
      fields: {
        courseName: input.courseName,
        studentName,
        studentEmail: input.studentEmail,
        branding: input.branding
      },
      from: buildEmailFromName('ClassroomIO'),
      idempotencyKey: `teacher-student-joined:${input.courseId}:${input.studentId}`,
      preference: { organizationId: input.organizationId }
    });
  } catch (error) {
    console.error('Failed to enqueue teacher join notification emails:', error);
  }
}

export type TCourseInviteContext = {
  organizationId: string;
  orgName: string;
  courseName: string;
  courseSlug: string;
  org: OrgUrlInfo;
  branding: EmailBranding;
};

/**
 * Resolves the course, organization and branding values every course-invite path needs.
 */
export async function resolveCourseInviteContext(courseId: string): Promise<TCourseInviteContext> {
  const course = await getCourseById(courseId);
  if (!course?.[0]) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  // Acceptance already rejects path-only courses; refuse the invite up front
  // so no learner receives a link that can never work.
  assertCourseNotPathOnly(course[0]);

  const courseOrgData = await getCourseWithOrgData(courseId);
  if (!courseOrgData) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const courseTitle = course[0].title;
  const courseSlug = course[0].slug ?? (await ensureCourseSlug(course[0].id, courseTitle));
  const branding = buildEmailBranding({
    name: courseOrgData.orgName,
    avatarUrl: courseOrgData.orgAvatarUrl,
    theme: courseOrgData.orgTheme
  });

  return {
    organizationId: courseOrgData.orgId,
    orgName: courseOrgData.orgName || 'ClassroomIO',
    courseName: courseOrgData.courseTitle || courseTitle || 'Course',
    courseSlug,
    org: {
      siteName: courseOrgData.orgSiteName ?? null,
      customDomain: courseOrgData.orgCustomDomain ?? null,
      isCustomDomainVerified: courseOrgData.orgIsCustomDomainVerified ?? null
    },
    branding
  };
}

type TCreateEmailInviteInput = {
  courseId: string;
  createdByProfileId: string;
  recipientEmail: string;
  policy: TInvitePolicy;
  orgName: string;
  organizationId: string;
  courseName: string;
  courseSlug: string;
  org: OrgUrlInfo;
  branding: EmailBranding;
  metadata?: Record<string, unknown>;
  shouldSend: boolean;
  reuseActiveInvite?: boolean;
};

type TCourseInviteWithLink = TCourseInvite & { inviteLink: string };

export type TCreateEmailInviteResult =
  | {
      created: true;
      invite: TCourseInviteWithLink;
      inviteId: string;
      sent: boolean;
      error: string | null;
    }
  | {
      created: false;
      invite: null;
      inviteId: string | null;
      sent: false;
      error: null;
    };

async function createInviteForEmail(
  input: TCreateEmailInviteInput,
  normalizedEmail: string
): Promise<{ invite: TCourseInviteWithLink | null; existingInviteId: string | null }> {
  const metadata = { ...(input.metadata || {}), source: 'DIRECT_EMAIL_INVITE' };
  const singleUsePolicy = { ...input.policy, maxUses: 1 };
  const { token, values } = newStudentInvite(
    input.courseId,
    input.createdByProfileId,
    singleUsePolicy,
    [normalizedEmail],
    null,
    metadata
  );

  if (!input.reuseActiveInvite) {
    const created = await createCourseInvite(values);
    const invite = await recordFreshInvite(
      input.courseId,
      input.createdByProfileId,
      normalizedEmail,
      input.courseSlug,
      input.org,
      { invite: created, token }
    );

    return { invite, existingInviteId: null };
  }

  const result = await createEnrollmentInviteIfAbsent(input.courseId, normalizedEmail, values);

  if (!result.invite) {
    return { invite: null, existingInviteId: result.existingInviteId };
  }

  const invite = await recordFreshInvite(
    input.courseId,
    input.createdByProfileId,
    normalizedEmail,
    input.courseSlug,
    input.org,
    { invite: result.invite, token }
  );

  return { invite, existingInviteId: null };
}

/**
 * Records a freshly committed invite (audit row plus enroll link). The invite
 * row commits before this step runs, so a failure here revokes it: otherwise a
 * retry would find the unsent invite and report `already_invited` without ever
 * sending an email.
 */
async function recordFreshInvite(
  courseId: string,
  createdByProfileId: string,
  targetEmail: string | null,
  courseSlug: string,
  org: OrgUrlInfo,
  created: { invite: TCourseInvite; token: string }
): Promise<TCourseInviteWithLink> {
  try {
    return await recordCreatedInvite(created.invite, created.token, createdByProfileId, targetEmail, courseSlug, org);
  } catch (error) {
    try {
      await revokeCourseInvite(courseId, created.invite.id, createdByProfileId);
    } catch (revokeError) {
      console.error('createInviteForEmail cleanup failed:', {
        inviteId: created.invite.id,
        error: revokeError
      });
    }

    throw error;
  }
}

/**
 * Creates one single-use invite per recipient with its CREATED audit in one transaction, then queues the invite
 * emails in one batch and records an EMAIL_SENT or EMAIL_FAILED audit for each. Results are in recipient order.
 */
async function createEmailInvitesAndSend(input: {
  courseId: string;
  createdByProfileId: string;
  recipientEmails: string[];
  policy: TInvitePolicy;
  orgName: string;
  organizationId: string;
  courseName: string;
  courseSlug: string;
  org: OrgUrlInfo;
  branding: EmailBranding;
  metadata?: Record<string, unknown>;
  shouldSend: boolean;
}) {
  const pending = input.recipientEmails.map((recipientEmail) => {
    const token = generateToken();

    return { recipientEmail, token, tokenHash: hashToken(token) };
  });

  const createdRows = await db.transaction(async (tx) => {
    const rows = await createCourseInvites(
      pending.map(({ recipientEmail, tokenHash }) => ({
        courseId: input.courseId,
        roleId: ROLE.STUDENT,
        tokenHash,
        createdByProfileId: input.createdByProfileId,
        expiresAt: input.policy.expiresAt,
        maxUses: 1,
        usedCount: 0,
        isRevoked: false,
        allowedEmails: [recipientEmail],
        allowedDomains: null,
        metadata: { ...(input.metadata || {}), source: 'DIRECT_EMAIL_INVITE' },
        cohortCourseId: input.policy.cohortCourseId ?? null
      })),
      tx
    );

    await createCourseInviteAudits(
      rows.map((row) => ({
        inviteId: row.id,
        courseId: input.courseId,
        eventType: 'CREATED' as const,
        actorProfileId: input.createdByProfileId,
        targetEmail: row.allowedEmails?.[0] ?? null,
        ipAddress: null,
        userAgent: null,
        metadata: { maxUses: row.maxUses, expiresAt: row.expiresAt }
      })),
      tx
    );

    return rows;
  });

  const rowByTokenHash = new Map(createdRows.map((row) => [row.tokenHash, row]));
  const invites = pending.map(({ recipientEmail, token, tokenHash }) => {
    const row = rowByTokenHash.get(tokenHash)!;
    const inviteLink = buildEnrollLink(input.courseSlug, token, input.org);

    return { recipientEmail, invite: { ...row, inviteLink } };
  });

  for (const { recipientEmail, invite } of invites) {
    await emitInviteWebhook(invite.id, input.courseId, 'CREATED', {
      actorProfileId: input.createdByProfileId,
      targetEmail: recipientEmail
    });
  }

  if (!input.shouldSend) {
    return invites.map(({ invite }) => ({ invite, sent: false, error: null as string | null }));
  }

  const outcomes = await enqueueTransactionalEmails(
    'studentCourseInvite',
    invites.map(({ recipientEmail, invite }) => ({
      to: recipientEmail,
      fields: {
        orgName: input.orgName,
        courseName: input.courseName,
        inviteLink: invite.inviteLink,
        expiresAt: getExpiryLabel(invite.expiresAt),
        branding: input.branding
      },
      from: buildEmailFromName(`${input.orgName} (via ClassroomIO.com)`),
      organizationId: input.organizationId,
      idempotencyKey: `course-invite-email:${invite.id}`
    }))
  );

  const results = invites.map(({ invite }, index) => {
    const outcome = outcomes[index];

    return {
      invite,
      sent: outcome.ok,
      error: outcome.ok ? (null as string | null) : outcome.error.message || 'Unknown email error'
    };
  });

  // Optimistic EMAIL_SENT — see comment in services/organization/invite.ts. The invites and emails already
  // exist, so a failed audit write is logged rather than failing the request and inviting a retry.
  const outcomeAudits = results.map(({ invite, sent, error }, index) => ({
    inviteId: invite.id,
    courseId: input.courseId,
    eventType: sent ? ('EMAIL_SENT' as const) : ('EMAIL_FAILED' as const),
    actorProfileId: input.createdByProfileId,
    targetEmail: invites[index].recipientEmail,
    ipAddress: null,
    userAgent: null,
    metadata: sent ? {} : { error }
  }));

  try {
    await createCourseInviteAudits(outcomeAudits);
  } catch (auditError) {
    console.error('Failed to record course invite email outcomes', { courseId: input.courseId, auditError });
  }

  return results;
}

/**
 * Creates the single-use invite for one email and sends it, or returns the usable invite that already
 * names that email when `reuseActiveInvite` is set. Only a freshly created invite sends an email.
 */
export async function createEmailInviteAndSend(input: TCreateEmailInviteInput): Promise<TCreateEmailInviteResult> {
  const normalizedEmail = input.recipientEmail.trim().toLowerCase();
  const { invite, existingInviteId } = await createInviteForEmail(input, normalizedEmail);

  if (!invite) {
    return { created: false, invite: null, inviteId: existingInviteId, sent: false, error: null };
  }

  if (!input.shouldSend) {
    return { created: true, invite, inviteId: invite.id, sent: false, error: null };
  }

  try {
    const { jobIds } = await enqueueTransactionalEmail('studentCourseInvite', {
      to: normalizedEmail,
      fields: {
        orgName: input.orgName,
        courseName: input.courseName,
        inviteLink: invite.inviteLink,
        expiresAt: getExpiryLabel(invite.expiresAt),
        branding: input.branding
      },
      from: buildEmailFromName(`${input.orgName} (via ClassroomIO.com)`),
      organizationId: input.organizationId,
      idempotencyKey: `course-invite-email:${invite.id}`
    });

    if (jobIds.length === 0) {
      throw new Error('Email queue accepted no recipients: invitation email was not queued');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown email error';

    try {
      await recordInviteAudit(invite.id, input.courseId, 'EMAIL_FAILED', {
        actorProfileId: input.createdByProfileId,
        targetEmail: normalizedEmail,
        metadata: { error: message }
      });
    } catch (auditError) {
      console.error(`Failed to record the failed course invite email for ${normalizedEmail}:`, auditError);
    }

    return { created: true, invite, inviteId: invite.id, sent: false, error: message };
  }

  try {
    await recordInviteAudit(invite.id, input.courseId, 'EMAIL_SENT', {
      actorProfileId: input.createdByProfileId,
      targetEmail: normalizedEmail
    });
  } catch (error) {
    console.error(`Failed to record the queued course invite email for ${normalizedEmail}:`, error);
  }

  return { created: true, invite, inviteId: invite.id, sent: true, error: null };
}

/** The cohort link an invite enrolls into, or null for Direct. */
async function resolveInviteCohortCourseId(courseId: string, cohortId: string | undefined): Promise<string | null> {
  if (!cohortId) return null;

  const link = await getCohortCourseLink(cohortId, courseId);
  if (!link) {
    throw new AppError('This cohort is not linked to the course', ErrorCodes.COHORT_NOT_FOUND, 404, 'cohortId');
  }

  return link.id;
}

/**
 * Creates secure student invite tokens for a course.
 * Supports both single-link and direct-email invite creation flows.
 */
export async function createStudentInvite(
  courseId: string,
  createdByProfileId: string,
  data: TCreateCourseInvite,
  source: TEventSource = 'dashboard'
) {
  const cohortCourseId = await resolveInviteCohortCourseId(courseId, data.cohortId);
  const policy = { ...resolveInvitePolicy(data), cohortCourseId };
  const allowedEmails = normalizeEmails(data.allowedEmails);
  const allowedDomains = normalizeDomains(data.allowedDomains);
  const recipients = getNormalizedRecipients(data.recipientEmails, data.recipientCsv);

  if (recipients.invalid.length > 0) {
    throw new AppError(
      `Invalid recipient emails found: ${recipients.invalid.slice(0, 5).join(', ')}`,
      ErrorCodes.VALIDATION_ERROR,
      400,
      'recipientEmails'
    );
  }

  const context = await resolveCourseInviteContext(courseId);

  if (recipients.valid.length === 0) {
    const createdInvite = await createSingleInvite(
      courseId,
      createdByProfileId,
      policy,
      allowedEmails,
      allowedDomains,
      data.metadata,
      null,
      context.courseSlug,
      context.org
    );

    captureLearnerInvited({
      profileId: createdByProfileId,
      orgId: context.organizationId,
      target: 'course',
      inviteType: 'link',
      count: 1,
      courseId,
      source
    });

    return {
      mode: 'single' as const,
      invites: [toInviteResponse(createdInvite)],
      inviteLink: createdInvite.inviteLink,
      duplicatesSkipped: recipients.duplicates,
      delivery: {
        requested: 0,
        sent: 0,
        failed: 0,
        failures: [] as Array<{ email: string; error: string }>
      }
    };
  }

  const inviteResults = await createEmailInvitesAndSend({
    courseId,
    createdByProfileId,
    recipientEmails: recipients.valid,
    policy,
    orgName: context.orgName,
    organizationId: context.organizationId,
    courseName: context.courseName,
    courseSlug: context.courseSlug,
    org: context.org,
    branding: context.branding,
    metadata: data.metadata,
    shouldSend: data.sendEmail
  });

  const sentCount = inviteResults.filter((result) => result.sent).length;

  captureLearnerInvited({
    profileId: createdByProfileId,
    orgId: context.organizationId,
    target: 'course',
    inviteType: 'email',
    count: inviteResults.length,
    courseId,
    source
  });

  const failures = inviteResults
    .filter((result) => !result.sent && result.error)
    .map((result) => ({
      email: result.invite?.allowedEmails?.[0] || 'unknown',
      error: result.error || 'Failed to send email'
    }));

  return {
    mode: 'bulk' as const,
    invites: inviteResults.map((result) => toInviteResponse(result.invite)),
    inviteLink: inviteResults[0]?.invite?.inviteLink || null,
    duplicatesSkipped: recipients.duplicates,
    delivery: {
      requested: recipients.valid.length,
      sent: sentCount,
      failed: recipients.valid.length - sentCount,
      failures
    }
  };
}

/**
 * Unified enrollment: with inviteToken validates and consumes invite; without token enrolls in free course only.
 *
 * Self-enrollment also requires the course to accept new students, and when the
 * org sets `internalEnrollmentOnly`, the user must already be an org member.
 * Invites bypass both checks — they are how non-members are let in.
 */
export async function enrollInCourse(
  courseId: string,
  user: TAuthUser,
  body: { inviteToken?: string },
  context: TInviteRequestContext = {}
) {
  if (!user.id || !user.email) {
    throw new AppError('Authenticated user email is required', ErrorCodes.UNAUTHORIZED, 401);
  }

  if (body.inviteToken) {
    return acceptStudentInvite(body.inviteToken, user, context);
  }

  const courseWithRelations = await getCourseWithRelations(courseId);
  if (!courseWithRelations) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const { groupId, cost: courseCost, status, isPublished, isPrivate, title } = courseWithRelations;
  const isPaidCourse = isCoursePaid(
    courseCost,
    courseWithRelations.metadata as { paymentEnabled?: boolean; paymentLink?: string | null } | null | undefined
  );
  if (isPaidCourse) {
    throw new AppError('Paid courses require an invite or payment', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (!groupId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  const org = courseWithRelations.org;
  if (!org) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (status !== 'ACTIVE' || !isPublished || isPrivate) {
    throw new AppError('This course is not available for enrollment', ErrorCodes.VALIDATION_ERROR, 400);
  }

  assertCourseNotPathOnly(courseWithRelations);

  const courseMetadata =
    (courseWithRelations.metadata as {
      allowSelfEnrollment?: boolean;
      allowNewStudent?: boolean;
      welcomeEmailMessage?: string | null;
    } | null) ?? null;
  const isInternalEnrollmentOnly = org.settings?.internalEnrollmentOnly ?? false;

  const orgMemberId = await getOrganizationMemberIdByOrgAndProfile(org.id, user.id);

  if (!isSelfEnrollmentAllowed(courseMetadata)) {
    throw new AppError('This course is not accepting new students', ErrorCodes.VALIDATION_ERROR, 400);
  }

  if (isInternalEnrollmentOnly && !orgMemberId) {
    throw new AppError(
      'This organization only allows its members to enroll. Ask an admin for an invitation.',
      ErrorCodes.FORBIDDEN,
      403
    );
  }

  const normalizedEmail = user.email.toLowerCase().trim();

  const { alreadyJoined, milestone, createdOrgMember, selfEnrolledMember } = await db.transaction(async (tx) => {
    let milestone: StudentMilestoneNotification | null = null;
    let createdOrgMember: TOrganizationmember | null = null;
    const existingMember = await getGroupMemberByGroupAndProfile(groupId, user.id, tx);

    if (existingMember) {
      if (existingMember.roleId === ROLE.STUDENT) {
        await recordDirectCourseGrant(
          { groupmemberId: existingMember.id, courseId, profileId: user.id },
          { source: 'SELF_ENROLL' },
          tx
        );
      }

      return { alreadyJoined: true, milestone, createdOrgMember, selfEnrolledMember: null };
    }

    if (!orgMemberId) {
      // Deferred so a rollback below cannot email admins about a seat never taken.
      milestone = await assertStudentCapacityOrThrow(org.id, 1, tx, { deferNotification: true });

      createdOrgMember = await createOrganizationMember(
        {
          organizationId: org.id,
          roleId: ROLE.STUDENT,
          profileId: user.id,
          email: normalizedEmail,
          verified: true
        },
        tx
      );
    }

    const [selfEnrolledMember] = await addGroupMember(
      {
        groupId,
        roleId: ROLE.STUDENT,
        profileId: user.id,
        email: normalizedEmail
      },
      tx
    );

    if (selfEnrolledMember) {
      await recordDirectCourseGrant(
        { groupmemberId: selfEnrolledMember.id, courseId, profileId: user.id },
        { source: 'SELF_ENROLL' },
        tx
      );
    }

    return { alreadyJoined: false, milestone, createdOrgMember, selfEnrolledMember: selfEnrolledMember ?? null };
  });

  if (milestone) {
    notifyStudentMilestone(milestone).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  if (alreadyJoined) {
    await ensureComplianceEnrollmentRecordsForProfiles([courseId], [user.id]);

    return {
      success: true,
      alreadyJoined: true,
      redirectTo: `/courses/${courseId}/lessons?next=true`
    };
  }

  if (createdOrgMember) {
    await emitOrganizationMemberWebhookEvent('organization.member.added', org.id, createdOrgMember, user.id);
  }

  if (selfEnrolledMember) {
    await emitCourseMemberAddedWebhookEvent(courseId, selfEnrolledMember, {
      source: buildMemberSource('self_enroll'),
      actorProfileId: user.id
    });
  }

  await invalidateOrgStats(org.id);

  await ensureComplianceEnrollmentRecordsForProfiles([courseId], [user.id]);

  await sendStudentJoinEmails({
    courseId,
    courseName: title,
    orgName: org.name,
    organizationId: org.id,
    org: { siteName: org.siteName, customDomain: org.customDomain, isCustomDomainVerified: org.isCustomDomainVerified },
    branding: buildEmailBranding({ name: org.name, avatarUrl: org.avatarUrl, theme: org.theme }),
    studentId: user.id,
    studentEmail: normalizedEmail,
    welcomeEmailMessage: courseMetadata?.welcomeEmailMessage
  });

  trackServerEvent({
    eventType: SERVER_EVENTS.ENROLLMENT_COMPLETED,
    orgId: org.id,
    userId: user.id,
    courseId,
    props: { path: 'free-enrollment' }
  });

  captureLearnersEnrolled([{ groupId, profileId: user.id, roleId: ROLE.STUDENT }], 'self');

  return {
    success: true,
    alreadyJoined: false,
    redirectTo: `/courses/${courseId}/lessons?next=true`
  };
}

type InviteActivity = {
  previewedCount: number;
  acceptedCount: number;
  emailSentCount: number;
  emailFailedCount: number;
  lastPreviewedAt: string | null;
  lastAcceptedAt: string | null;
  lastEmailSentAt: string | null;
};

function buildInviteActivityMap(
  stats: Awaited<ReturnType<typeof listCourseInviteAuditStats>>
): Map<string, InviteActivity> {
  const statsByInvite = new Map<string, InviteActivity>();

  for (const row of stats) {
    if (!statsByInvite.has(row.inviteId)) {
      statsByInvite.set(row.inviteId, {
        previewedCount: 0,
        acceptedCount: 0,
        emailSentCount: 0,
        emailFailedCount: 0,
        lastPreviewedAt: null,
        lastAcceptedAt: null,
        lastEmailSentAt: null
      });
    }

    const current = statsByInvite.get(row.inviteId)!;
    if (row.eventType === 'PREVIEWED') {
      current.previewedCount = row.count;
      current.lastPreviewedAt = row.lastAt;
    }
    if (row.eventType === 'ACCEPTED') {
      current.acceptedCount = row.count;
      current.lastAcceptedAt = row.lastAt;
    }
    if (row.eventType === 'EMAIL_SENT') {
      current.emailSentCount = row.count;
      current.lastEmailSentAt = row.lastAt;
    }
    if (row.eventType === 'EMAIL_FAILED') {
      current.emailFailedCount = row.count;
    }
  }

  return statsByInvite;
}

function enrichInviteWithActivity(invite: TCourseInviteListItem, statsByInvite: Map<string, InviteActivity>) {
  const status = getInviteStatus(invite);
  const activity = statsByInvite.get(invite.id) || {
    previewedCount: 0,
    acceptedCount: 0,
    emailSentCount: 0,
    emailFailedCount: 0,
    lastPreviewedAt: null,
    lastAcceptedAt: null,
    lastEmailSentAt: null
  };

  return {
    ...invite,
    status,
    usesRemaining: Math.max(invite.maxUses - invite.usedCount, 0),
    activity
  };
}

/**
 * Lists secure invites for a course, enriched with activity stats.
 */
export async function listStudentInvites(courseId: string) {
  const [invites, stats] = await Promise.all([listCourseInvites(courseId), listCourseInviteAuditStats(courseId)]);
  const statsByInvite = buildInviteActivityMap(stats);

  return invites.map((invite) => enrichInviteWithActivity(invite, statsByInvite));
}

export async function listPaginatedStudentInvites(courseId: string, options: { page: number; limit: number }) {
  const result = await getPaginatedCourseInvites(courseId, options);
  const stats = await listCourseInviteAuditStatsForInvites(
    courseId,
    result.items.map((invite) => invite.id)
  );
  const statsByInvite = buildInviteActivityMap(stats);

  return {
    ...result,
    items: result.items.map((invite) => enrichInviteWithActivity(invite, statsByInvite))
  };
}

export async function getStudentInviteAuditTrail(courseId: string, inviteId: string) {
  const invite = await getCourseInviteById(courseId, inviteId);
  if (!invite) {
    throw new AppError('Invite not found', ErrorCodes.NOT_FOUND, 404);
  }

  return listCourseInviteAudit(courseId, inviteId, 200);
}

/**
 * Revokes an invite for a course.
 */
export async function revokeStudentInvite(courseId: string, inviteId: string, revokedByProfileId: string) {
  const invite = await getCourseInviteById(courseId, inviteId);
  if (!invite) {
    throw new AppError('Invite not found', ErrorCodes.NOT_FOUND, 404);
  }

  if (invite.isRevoked) {
    return {
      id: invite.id,
      status: getInviteStatus(invite),
      isRevoked: true
    };
  }

  const revoked = await revokeCourseInvite(courseId, inviteId, revokedByProfileId);
  if (!revoked) {
    throw new AppError('Invite not found', ErrorCodes.NOT_FOUND, 404);
  }

  await recordInviteAudit(revoked.id, courseId, 'REVOKED', {
    actorProfileId: revokedByProfileId
  });

  return {
    id: revoked.id,
    status: getInviteStatus(revoked),
    isRevoked: revoked.isRevoked
  };
}

/**
 * Public invite preview by token.
 */
export async function previewStudentInvite(token: string, context: TInviteRequestContext = {}) {
  const tokenHash = hashToken(token);
  const data = await getCourseInviteByTokenHash(tokenHash);

  if (!data) {
    throw new AppError('Invalid invite link', ErrorCodes.NOT_FOUND, 404);
  }

  const sinceIso = new Date(Date.now() - ANOMALY_WINDOW_MINUTES * 60 * 1000).toISOString();
  const ipDiversity = await countInviteDistinctPreviewIps(data.invite.id, sinceIso);

  if (ipDiversity >= MAX_PREVIEW_IP_DIVERSITY) {
    await recordInviteAudit(data.invite.id, data.invite.courseId, 'ABUSE_BLOCKED', {
      targetEmail: null,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      metadata: {
        reason: 'preview_ip_diversity',
        uniqueIpCount: ipDiversity
      }
    });

    throw new AppError('Suspicious invite activity detected', ErrorCodes.VALIDATION_ERROR, 429);
  }

  await recordInviteAudit(data.invite.id, data.invite.courseId, 'PREVIEWED', {
    ipAddress: context.ipAddress,
    userAgent: context.userAgent
  });

  const status = getInviteStatus(data.invite);
  const recipientEmail = data.invite.allowedEmails?.[0]?.toLowerCase().trim() || null;
  let recipientExists = false;

  if (recipientEmail) {
    try {
      const profile = await getProfileByEmail(recipientEmail);
      recipientExists = !!profile;
    } catch (error) {
      console.error('previewStudentInvite getProfileByEmail error:', error);
    }
  }
  const courseMetadata = data.course.metadata as { allowSelfEnrollment?: boolean; allowNewStudent?: boolean } | null;

  return {
    invite: {
      id: data.invite.id,
      roleId: data.invite.roleId,
      expiresAt: data.invite.expiresAt,
      maxUses: data.invite.maxUses,
      usedCount: data.invite.usedCount,
      status,
      requiresEmailMatch: !!(data.invite.allowedEmails?.length || data.invite.allowedDomains?.length)
    },
    organization: {
      ...data.organization,
      theme: data.organization.theme ?? undefined
    },
    course: {
      id: data.course.id,
      title: data.course.title,
      description: data.course.description,
      allowSelfEnrollment: isSelfEnrollmentAllowed(courseMetadata),
      isPublished: data.course.isPublished,
      status: data.course.status,
      slug: data.course.slug ?? undefined,
      cost: data.course.cost
    },
    inviteContext: {
      recipientEmail,
      recipientExists
    }
  };
}

type InviteAcceptOptions = {
  loadBundle: (client: DbOrTxClient) => Promise<TCourseInviteAcceptBundle | null>;
  requireAllowedEmail: boolean;
};

/**
 * Accepts a student invite token and enrolls the user transactionally.
 */
export async function acceptStudentInvite(token: string, user: TAuthUser, context: TInviteRequestContext = {}) {
  const tokenHash = hashToken(token);

  return acceptStudentInviteWith(
    {
      loadBundle: (client) => selectCourseInviteAcceptBundleByTokenHash(client, tokenHash),
      requireAllowedEmail: false
    },
    user,
    context
  );
}

/**
 * Accepts a student invite by id for a signed-in learner. Possession of an id proves nothing,
 * so the invite must name the caller's verified email.
 */
export async function acceptStudentInviteById(inviteId: string, user: TAuthUser, context: TInviteRequestContext = {}) {
  if (!user.emailVerified) {
    throw new AppError('Verify your email address to accept this invite', ErrorCodes.FORBIDDEN, 403);
  }

  return acceptStudentInviteWith(
    {
      loadBundle: (client) => selectCourseInviteAcceptBundleByInviteId(client, inviteId),
      requireAllowedEmail: true
    },
    user,
    context
  );
}

/** The group an accepted invite enrolls into: its cohort link's group, or the course's Direct group. */
async function resolveInviteEnrollment(
  invite: { cohortCourseId: string | null },
  course: { groupId: string; title: string },
  organizationId: string,
  tx: DbOrTxClient
): Promise<{ groupId: string; cohortId: string | null }> {
  if (!invite.cohortCourseId) return { groupId: course.groupId, cohortId: null };

  const link = await getCohortCourseLinkById(invite.cohortCourseId, tx);
  if (!link) {
    throw new AppError('This invite is no longer valid', ErrorCodes.NOT_FOUND, 404);
  }

  const groupId =
    link.groupId ?? (await createCohortCourseGroup({ id: link.id, organizationId, name: course.title }, tx));

  return { groupId, cohortId: link.cohortId };
}

async function recordInviteGrant(
  enrollment: { cohortId: string | null },
  entry: { groupmemberId: string; courseId: string; profileId: string },
  grantedByProfileId: string | undefined,
  tx: DbOrTxClient
) {
  if (enrollment.cohortId) {
    await grantCourseAccess({ ...entry, source: 'COHORT', cohortId: enrollment.cohortId, grantedByProfileId }, tx);

    return;
  }

  await recordDirectCourseGrant(entry, { source: 'INVITE', grantedByProfileId }, tx);
}

async function joinInviteCohort(cohortCourseId: string, profileId: string, email: string, tx: DbOrTxClient) {
  const link = await getCohortCourseLinkById(cohortCourseId, tx);
  if (!link) return;

  await insertCohortMemberIfAbsent({ cohortId: link.cohortId, profileId, roleId: ROLE.STUDENT, email }, tx);
}

async function acceptStudentInviteWith(options: InviteAcceptOptions, user: TAuthUser, context: TInviteRequestContext) {
  if (!user.id || !user.email) {
    throw new AppError('Authenticated user email is required', ErrorCodes.UNAUTHORIZED, 401);
  }

  const normalizedEmail = user.email.toLowerCase().trim();

  const result = await db.transaction(async (tx) => {
    const inviteRow = await options.loadBundle(tx);

    if (!inviteRow) {
      throw new AppError('Invalid invite link', ErrorCodes.NOT_FOUND, 404);
    }

    const { invite, course, organization } = inviteRow;

    assertCourseNotPathOnly(course);

    const sinceIso = new Date(Date.now() - ANOMALY_WINDOW_MINUTES * 60 * 1000).toISOString();
    const ipDiversity = await countInviteDistinctPreviewIps(invite.id, sinceIso);
    if (ipDiversity >= MAX_PREVIEW_IP_DIVERSITY) {
      await recordInviteAudit(invite.id, invite.courseId, 'ABUSE_BLOCKED', {
        actorProfileId: user.id,
        targetEmail: normalizedEmail,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata: {
          reason: 'accept_ip_diversity',
          uniqueIpCount: ipDiversity
        }
      });
      throw new AppError('Suspicious invite activity detected', ErrorCodes.VALIDATION_ERROR, 429);
    }

    if (invite.roleId !== ROLE.STUDENT) {
      throw new AppError('This invite is not valid for student enrollment', ErrorCodes.UNAUTHORIZED, 403);
    }

    if (course.status !== 'ACTIVE' || !course.isPublished) {
      throw new AppError('This course is not available for enrollment', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const status = getInviteStatus(invite);
    if (status === 'REVOKED') {
      throw new AppError('This invite has been revoked', ErrorCodes.UNAUTHORIZED, 403);
    }
    if (status === 'EXPIRED') {
      throw new AppError('This invite link has expired', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const allowedEmails = invite.allowedEmails?.map((email) => email.toLowerCase()) || [];
    const isEmailRestrictionMissing = options.requireAllowedEmail && allowedEmails.length === 0;
    if (isEmailRestrictionMissing || (allowedEmails.length > 0 && !allowedEmails.includes(normalizedEmail))) {
      throw new AppError('This invite is restricted to a different email address', ErrorCodes.INVITE_RESTRICTED, 403);
    }

    const allowedDomains = invite.allowedDomains?.map((domain) => domain.toLowerCase()) || [];
    if (allowedDomains.length > 0 && !allowedDomains.includes(getEmailDomain(normalizedEmail))) {
      throw new AppError('This invite is restricted to specific email domains', ErrorCodes.INVITE_RESTRICTED, 403);
    }

    const enrollment = await resolveInviteEnrollment(invite, course, organization.id, tx);

    // Idempotent behavior: if user is already enrolled, don't consume invite again.
    // Runs only after the invite checks above, so a revoked, expired or
    // restricted token can never restore access. A used-up link still answers
    // "already joined" to its members, but without re-granting: grant upserts
    // reactivate revoked grants.
    const existingMember = await getGroupMemberByGroupAndProfile(enrollment.groupId, user.id, tx);

    if (existingMember) {
      if (existingMember.roleId === ROLE.STUDENT && status !== 'USED_UP') {
        await recordInviteGrant(
          enrollment,
          { groupmemberId: existingMember.id, courseId: course.id, profileId: user.id },
          invite.createdByProfileId ?? undefined,
          tx
        );
      }

      await markUserAndProfileEmailVerified(user.id, tx);

      await recordInviteAudit(invite.id, invite.courseId, 'ACCEPTED', {
        actorProfileId: user.id,
        targetEmail: normalizedEmail,
        ipAddress: context.ipAddress,
        userAgent: context.userAgent,
        metadata: { alreadyJoined: true },
        deferWebhook: true
      });

      return {
        alreadyJoined: true,
        inviteId: invite.id,
        enrolledMember: null,
        createdOrgMember: null,
        courseId: course.id,
        courseName: course.title,
        orgName: organization.name,
        organizationId: organization.id,
        orgSiteName: organization.siteName,
        orgCustomDomain: organization.customDomain,
        orgIsCustomDomainVerified: organization.isCustomDomainVerified,
        orgAvatarUrl: organization.avatarUrl,
        orgTheme: organization.theme,
        studentMilestoneNotification: null
      };
    }

    if (status === 'USED_UP') {
      throw new AppError('This invite has reached its usage limit', ErrorCodes.VALIDATION_ERROR, 400);
    }

    const orgMemberId = await getOrganizationMemberIdByOrgAndProfile(organization.id, user.id, tx);
    let studentMilestoneNotification: StudentMilestoneNotification | null = null;
    let createdOrgMember: TOrganizationmember | null = null;

    if (!orgMemberId) {
      studentMilestoneNotification = await assertStudentCapacityOrThrow(organization.id, 1, tx, {
        deferNotification: true
      });

      createdOrgMember = await createOrganizationMember(
        {
          organizationId: organization.id,
          roleId: ROLE.STUDENT,
          profileId: user.id,
          email: normalizedEmail,
          verified: true
        },
        tx
      );
    }

    const [enrolledMember] = await addGroupMember(
      {
        groupId: enrollment.groupId,
        roleId: ROLE.STUDENT,
        profileId: user.id,
        email: normalizedEmail
      },
      tx
    );

    if (invite.cohortCourseId) {
      await joinInviteCohort(invite.cohortCourseId, user.id, normalizedEmail, tx);
    }

    if (enrolledMember) {
      await recordInviteGrant(
        enrollment,
        { groupmemberId: enrolledMember.id, courseId: course.id, profileId: user.id },
        invite.createdByProfileId ?? undefined,
        tx
      );
    }

    await markUserAndProfileEmailVerified(user.id, tx);

    const consumeInvite = await optimisticIncrementCourseInviteUsedCount(tx, invite.id, invite.usedCount);

    if (!consumeInvite) {
      throw new AppError('This invite was already used. Please try another link.', ErrorCodes.VALIDATION_ERROR, 409);
    }

    await recordInviteAudit(invite.id, invite.courseId, 'ACCEPTED', {
      actorProfileId: user.id,
      targetEmail: normalizedEmail,
      ipAddress: context.ipAddress,
      userAgent: context.userAgent,
      metadata: { alreadyJoined: false },
      deferWebhook: true
    });

    return {
      alreadyJoined: false,
      inviteId: invite.id,
      enrolledMember: enrolledMember ?? null,
      createdOrgMember,
      courseId: course.id,
      courseName: course.title,
      orgName: organization.name,
      organizationId: organization.id,
      orgSiteName: organization.siteName,
      orgCustomDomain: organization.customDomain,
      orgIsCustomDomainVerified: organization.isCustomDomainVerified,
      orgAvatarUrl: organization.avatarUrl,
      orgTheme: organization.theme,
      studentMilestoneNotification,
      cohortCourseId: invite.cohortCourseId,
      welcomeEmailMessage:
        (course.metadata as { welcomeEmailMessage?: string | null } | null)?.welcomeEmailMessage ?? null
    };
  });

  await emitInviteWebhook(result.inviteId, result.courseId, 'ACCEPTED', {
    actorProfileId: user.id,
    targetEmail: normalizedEmail
  });

  if (result.createdOrgMember) {
    await emitOrganizationMemberWebhookEvent(
      'organization.member.added',
      result.organizationId,
      result.createdOrgMember,
      user.id
    );
  }

  if (result.enrolledMember) {
    await emitCourseMemberAddedWebhookEvent(result.courseId, result.enrolledMember, {
      source: buildMemberSource('invite', { inviteId: result.inviteId }),
      actorProfileId: user.id
    });
    captureLearnersEnrolled([result.enrolledMember], 'invite');
  }

  if (!result.alreadyJoined) {
    await invalidateOrgStats(result.organizationId);
  }

  if (result.studentMilestoneNotification) {
    notifyStudentMilestone(result.studentMilestoneNotification).catch((error) => {
      console.error('notifyStudentMilestone error:', error);
    });
  }

  await ensureComplianceEnrollmentRecordsForProfiles([result.courseId], [user.id]);

  if (!result.alreadyJoined) {
    await sendStudentJoinEmails({
      courseId: result.courseId,
      courseName: result.courseName,
      orgName: result.orgName,
      organizationId: result.organizationId,
      org: {
        siteName: result.orgSiteName,
        customDomain: result.orgCustomDomain,
        isCustomDomainVerified: result.orgIsCustomDomainVerified
      },
      branding: buildEmailBranding({
        name: result.orgName,
        avatarUrl: result.orgAvatarUrl,
        theme: result.orgTheme
      }),
      studentId: user.id,
      studentEmail: normalizedEmail,
      welcomeEmailMessage: result.welcomeEmailMessage,
      cohortCourseId: result.cohortCourseId
    });

    trackServerEvent({
      eventType: SERVER_EVENTS.ENROLLMENT_COMPLETED,
      userId: user.id,
      courseId: result.courseId,
      props: { path: 'invite' }
    });
  }

  return {
    success: true,
    alreadyJoined: result.alreadyJoined,
    redirectTo: `/courses/${result.courseId}/lessons?next=true`
  };
}
