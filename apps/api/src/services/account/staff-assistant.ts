import { convertToModelMessages, streamText, type UIMessage } from 'ai';

import { listGradingQueue, listTeachingCourses } from '@api/services/account/teaching';
import {
  getTeachingStats,
  listSubmissionHistory,
  listTeachingLearners,
  listUpcomingSubmissions,
  listUpcomingTeachingSessions,
  type TeachingScope
} from '@api/services/account/teaching-insights';
import { getOrganizationHealth, listOrganizationPeopleService } from '@api/services/organization/insights';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { AIProvider } from '@cio/ai-assistant';
import { buildStaffAssistantSystemPrompt, type StaffAssistantRole } from '@cio/ai-assistant/prompt/staff';
import { createModel, getProviderConfigForProvider } from '@cio/ai-assistant/providers';
import { enforceTokenBalance, recordTokenUsage } from '@cio/core/services/agent/usage';
import { getProfileById } from '@cio/db/queries/auth';
import { countNewEnrollmentsByCourse } from '@cio/db/queries/teaching/stats';
import { AGENT_MODELS, DEFAULT_PICKER_MODEL_ID } from '@cio/utils/agent-models';
import { ROLE } from '@cio/utils/constants/roles';

const DAY_MS = 24 * 60 * 60 * 1000;
const GROWTH_WINDOW_DAYS = 30;
const CONTEXT_COURSE_LIMIT = 20;
const CONTEXT_NUDGE_LIMIT = 10;
const CONTEXT_WAITING_LIMIT = 8;
const CONTEXT_GRADED_LIMIT = 8;
const CONTEXT_DUE_LIMIT = 5;
const CONTEXT_SESSION_LIMIT = 5;
const CONTEXT_TEAM_LIMIT = 15;

type TeachingCourse = Awaited<ReturnType<typeof listTeachingCourses>>[number];

type OrganizationPerson = Awaited<ReturnType<typeof listOrganizationPeopleService>>['items'][number];

export type StaffAssistantContext = { text: string; usageCourseId: string | null };

/** Maps an organization role id to the staff assistant role. Throws 403 for anyone who is not an admin or tutor. */
export function staffAssistantRoleOf(roleId: number | undefined): StaffAssistantRole {
  if (roleId === ROLE.ADMIN) return 'admin';
  if (roleId === ROLE.TUTOR) return 'tutor';

  throw new AppError(
    'Only organization admins and tutors can use this assistant',
    ErrorCodes.ORG_TEAM_NOT_AUTHORIZED,
    403
  );
}

function day(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : 'never';
}

function courseLine(course: TeachingCourse, newEnrollments: number): string {
  const state = course.isPublished ? 'published' : 'draft';
  const overdue = course.overdue === null ? '' : `, ${course.overdue} past their compliance due date`;

  return `- ${course.title} (${course.type}, ${state}): ${course.enrolled} enrolled, ${newEnrollments} new in the last ${GROWTH_WINDOW_DAYS} days, ${course.completed} completed (${course.completionRate}% completion), ${course.averageProgress}% average progress, ${course.toGrade} to grade${overdue}`;
}

function personLine(person: OrganizationPerson): string {
  const status = person.invited ? 'invited, not joined yet' : `last active ${day(person.lastActiveAt)}`;

  return `- ${person.fullname || person.email}: ${person.courseCount} courses, ${status}`;
}

async function buildAcademySection(orgId: string, profileId: string): Promise<string> {
  const [health, admins, tutors] = await Promise.all([
    getOrganizationHealth(orgId, profileId),
    listOrganizationPeopleService(orgId, { role: 'admins', page: 1, limit: CONTEXT_TEAM_LIMIT }),
    listOrganizationPeopleService(orgId, { role: 'tutors', page: 1, limit: CONTEXT_TEAM_LIMIT })
  ]);
  const seriesStart = health.learnerSeries[0];
  const seriesEnd = health.learnerSeries.at(-1);
  const growthLine =
    seriesStart && seriesEnd
      ? `- Learner total: ${seriesStart.learners} on ${seriesStart.day}, ${seriesEnd.learners} on ${seriesEnd.day}`
      : '- Learner total over the last 30 days: no data';

  return `## Academy
- Learners: ${health.learners}, active in the last 30 days: ${health.activeLearners}, active in the last 7 days: ${health.activeLearnersThisWeek}
- New learners this calendar month: ${health.newLearnersThisMonth}
${growthLine}
- Completion rate: ${health.completionRate}%, average progress: ${health.averageProgress}%
- Certificates earned: ${health.certificates}
- Learner activity events in the last 7 days: ${health.recentActivity}
- Courses: ${health.courses.total} (${health.courses.published} published, ${health.courses.drafts} drafts)

## Team
Admins (${admins.counts.admins}):
${admins.items.map(personLine).join('\n') || '- None'}
Tutors (${tutors.counts.tutors}):
${tutors.items.map(personLine).join('\n') || '- None'}`;
}

/**
 * Builds the text block of the staff member's data that grounds the staff assistant: an admin gets every course in the
 * organization plus academy health and the team, a tutor gets the courses they teach. Lists are trimmed to fixed sizes.
 * `usageCourseId` is the course token usage is recorded against, or null when there are no courses.
 */
export async function buildStaffAssistantContext(params: {
  orgId: string;
  profileId: string;
  role: StaffAssistantRole;
}): Promise<StaffAssistantContext> {
  const { orgId, profileId, role } = params;
  const isOrgAdmin = role === 'admin';
  const scope: TeachingScope = { orgId, profileId, isOrgAdmin };
  const [profile, stats, courses, nudges, waiting, graded, dueSoon, sessions, academySection] = await Promise.all([
    getProfileById(profileId),
    getTeachingStats(scope),
    listTeachingCourses(orgId, profileId, isOrgAdmin),
    listTeachingLearners(scope, { filter: 'needs-nudge', page: 1, limit: CONTEXT_NUDGE_LIMIT }),
    listGradingQueue(orgId, profileId, isOrgAdmin),
    listSubmissionHistory(scope, { page: 1, limit: CONTEXT_GRADED_LIMIT }),
    listUpcomingSubmissions(scope),
    listUpcomingTeachingSessions(scope, { limit: CONTEXT_SESSION_LIMIT }),
    isOrgAdmin ? buildAcademySection(orgId, profileId) : Promise.resolve(null)
  ]);
  const growthSince = new Date(Date.now() - GROWTH_WINDOW_DAYS * DAY_MS);
  const newEnrollments = await countNewEnrollmentsByCourse(
    courses.map((course) => course.id),
    growthSince
  );

  const shownCourses = [...courses]
    .sort((left, right) => right.enrolled - left.enrolled)
    .slice(0, CONTEXT_COURSE_LIMIT);
  const courseLines = shownCourses.map((course) => courseLine(course, newEnrollments.get(course.id) ?? 0));
  const nudgeLines = nudges.items.map((learner) => {
    const reason =
      learner.nudgeReason === 'failed_quiz'
        ? `failed ${learner.failedExercise?.title || 'an exercise'} twice without a pass`
        : 'no activity for a week';
    const lastNudged = learner.lastNudgedAt ? `, last nudged ${day(learner.lastNudgedAt)}` : '';

    return `- ${learner.fullname} in ${learner.course.title}: ${learner.progressPercent}% progress, last active ${day(learner.lastActivityAt)}, ${reason}${lastNudged}`;
  });
  const waitingLines = [...waiting]
    .sort((left, right) => (right.submittedAt ?? '').localeCompare(left.submittedAt ?? ''))
    .slice(0, CONTEXT_WAITING_LIMIT)
    .map(
      (submission) =>
        `- ${submission.student?.fullname || 'A learner'}: ${submission.exerciseTitle} in ${submission.courseTitle}, submitted ${day(submission.submittedAt)}${submission.isLate ? ', late' : ''}`
    );
  const gradedLines = graded.items.map(
    (submission) =>
      `- ${submission.student?.fullname || submission.student?.username || 'A learner'}: ${submission.exerciseTitle} in ${submission.courseTitle}, ${submission.total} of ${submission.maxPoints} points, graded ${day(submission.gradedAt)}`
  );
  const dueLines = dueSoon
    .slice(0, CONTEXT_DUE_LIMIT)
    .map(
      (exercise) =>
        `- ${exercise.title} in ${exercise.courseTitle}: due ${exercise.dueBy}, ${exercise.submittedCount} of ${exercise.studentCount} submitted`
    );
  const sessionLines = sessions.map(
    (session) =>
      `- ${session.title} in ${session.courseTitle}: starts ${session.lessonAt}, ${session.registeredCount} of ${session.studentCount} registered${session.isLive ? ', live now' : ''}`
  );
  const scopeLine = isOrgAdmin ? 'every course in the organization' : 'the courses this tutor teaches';
  const completionBefore =
    stats.completionRateLastWeek === null ? '' : ` (${stats.completionRateLastWeek}% a week ago)`;
  const averageScore = stats.averageQuizScore === null ? 'nothing graded yet' : `${stats.averageQuizScore}%`;

  const text = `# Staff Context

Now: ${new Date().toISOString()}
Staff member: ${profile?.fullname || 'Unknown'} (${role})
Data covers: ${scopeLine}
${academySection ? `\n${academySection}\n` : ''}
## Teaching numbers
- Courses: ${stats.courses}
- Learners: ${stats.learners}, active in the last 30 days: ${stats.activeLearners}
- New learners in the last 7 days: ${stats.newLearnersThisWeek}
- Average progress: ${stats.averageCompletion}%
- Completion rate: ${stats.completionRate}%${completionBefore}, ${stats.completions} completions, median ${stats.medianDaysToFinish ?? 'unknown'} days to finish
- Submissions waiting for a grade: ${stats.itemsToReview}
- Average graded score: ${averageScore} across ${stats.gradedAttempts} graded attempts

## Courses (${shownCourses.length} of ${courses.length}, most enrolled first)
${courseLines.join('\n') || '- None'}

## Learners who need a nudge (${nudgeLines.length} of ${nudges.pagination.total})
${nudgeLines.join('\n') || '- None'}

## Submissions waiting for a grade (${waitingLines.length} of ${waiting.length}, newest first)
${waitingLines.join('\n') || '- None'}

## Recently graded submissions
${gradedLines.join('\n') || '- None'}

## Exercises due soon
${dueLines.join('\n') || '- None'}

## Upcoming live classes
${sessionLines.join('\n') || '- None'}`;

  return { text, usageCourseId: courses[0]?.id ?? null };
}

/**
 * Streams an answer from the staff assistant, grounded in {@link buildStaffAssistantContext}. Throws 403 unless the
 * caller is an admin or tutor of the organization and 402 when the organization has no AI tokens left. Usage is
 * charged to the organization.
 */
export async function streamStaffAssistantReply(params: {
  orgId: string;
  profileId: string;
  roleId: number | undefined;
  messages: UIMessage[];
}): Promise<Response> {
  const { orgId, profileId } = params;
  const role = staffAssistantRoleOf(params.roleId);

  await enforceTokenBalance(orgId);

  const modelDescriptor = AGENT_MODELS[DEFAULT_PICKER_MODEL_ID];
  const baseProviderConfig = getProviderConfigForProvider(modelDescriptor.provider as AIProvider);
  if (!baseProviderConfig) {
    throw new AppError('AI assistant is not configured', 'AI_NOT_CONFIGURED', 503);
  }

  const providerConfig = { ...baseProviderConfig, model: modelDescriptor.backendModelId };
  const context = await buildStaffAssistantContext({ orgId, profileId, role });
  const modelMessages = await convertToModelMessages(params.messages);

  const result = streamText({
    model: createModel(providerConfig),
    maxRetries: 2,
    system: buildStaffAssistantSystemPrompt(role),
    messages: [{ role: 'user', content: [{ type: 'text', text: context.text }] }, ...modelMessages],
    onFinish: async ({ totalUsage }) => {
      const usageCourseId = context.usageCourseId;
      if (!usageCourseId) return;

      const promptTokens = totalUsage?.inputTokens ?? 0;
      const completionTokens = totalUsage?.outputTokens ?? 0;

      await recordTokenUsage(
        orgId,
        profileId,
        usageCourseId,
        { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens },
        providerConfig.model || providerConfig.provider
      );
    }
  });

  return result.toUIMessageStreamResponse();
}
