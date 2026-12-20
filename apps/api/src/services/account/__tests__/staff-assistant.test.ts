import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  listTeachingCourses: vi.fn(),
  listGradingQueue: vi.fn(),
  getTeachingStats: vi.fn(),
  listTeachingLearners: vi.fn(),
  listSubmissionHistory: vi.fn(),
  listUpcomingSubmissions: vi.fn(),
  listUpcomingTeachingSessions: vi.fn(),
  getOrganizationHealth: vi.fn(),
  listOrganizationPeopleService: vi.fn(),
  getProfileById: vi.fn(),
  countNewEnrollmentsByCourse: vi.fn(),
  enforceTokenBalance: vi.fn(),
  recordTokenUsage: vi.fn(),
  streamText: vi.fn(),
  convertToModelMessages: vi.fn()
}));

vi.mock('@api/services/account/teaching', () => ({
  listTeachingCourses: mocks.listTeachingCourses,
  listGradingQueue: mocks.listGradingQueue
}));
vi.mock('@api/services/account/teaching-insights', () => ({
  getTeachingStats: mocks.getTeachingStats,
  listTeachingLearners: mocks.listTeachingLearners,
  listSubmissionHistory: mocks.listSubmissionHistory,
  listUpcomingSubmissions: mocks.listUpcomingSubmissions,
  listUpcomingTeachingSessions: mocks.listUpcomingTeachingSessions
}));
vi.mock('@api/services/organization/insights', () => ({
  getOrganizationHealth: mocks.getOrganizationHealth,
  listOrganizationPeopleService: mocks.listOrganizationPeopleService
}));
vi.mock('@cio/db/queries/auth', () => ({ getProfileById: mocks.getProfileById }));
vi.mock('@cio/db/queries/teaching/stats', () => ({
  countNewEnrollmentsByCourse: mocks.countNewEnrollmentsByCourse
}));
vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  recordTokenUsage: mocks.recordTokenUsage
}));
vi.mock('@cio/ai-assistant', () => ({ AIProvider: { GOOGLE: 'google' } }));
vi.mock('@cio/ai-assistant/providers', () => ({
  getProviderConfigForProvider: () => ({ provider: 'google', apiKey: 'key' }),
  createModel: () => ({})
}));
vi.mock('ai', () => ({
  streamText: mocks.streamText,
  convertToModelMessages: mocks.convertToModelMessages
}));

import {
  buildStaffAssistantContext,
  staffAssistantRoleOf,
  streamStaffAssistantReply
} from '@api/services/account/staff-assistant';
import { ROLE } from '@cio/utils/constants/roles';

const ORG_ID = 'org-1';
const PROFILE_ID = 'staff-1';

function course(id: string, title: string, enrolled: number, completionRate: number) {
  return {
    id,
    title,
    type: 'SELF_PACED',
    isPublished: true,
    enrolled,
    completed: Math.round((enrolled * completionRate) / 100),
    completionRate,
    averageProgress: 50,
    overdue: null,
    toGrade: 1
  };
}

function person(fullname: string) {
  return {
    fullname,
    email: `${fullname.toLowerCase()}@example.com`,
    invited: false,
    lastActiveAt: '2026-12-18T10:00:00.000Z',
    courseCount: 2
  };
}

describe('staffAssistantRoleOf', () => {
  it('maps admins and tutors and refuses everyone else with 403', () => {
    expect(staffAssistantRoleOf(ROLE.ADMIN)).toBe('admin');
    expect(staffAssistantRoleOf(ROLE.TUTOR)).toBe('tutor');
    expect(() => staffAssistantRoleOf(ROLE.STUDENT)).toThrow(expect.objectContaining({ statusCode: 403 }));
    expect(() => staffAssistantRoleOf(undefined)).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getProfileById.mockResolvedValue({ fullname: 'Ada Tutor' });
  mocks.getTeachingStats.mockResolvedValue({
    courses: 2,
    learners: 30,
    activeLearners: 12,
    averageCompletion: 40,
    itemsToReview: 3,
    averageQuizScore: 78,
    newLearnersThisWeek: 4,
    completionRate: 25,
    completionRateLastWeek: 20,
    gradedAttempts: 9,
    medianDaysToFinish: 14,
    completions: 6
  });
  mocks.listTeachingCourses.mockResolvedValue([
    course('course-small', 'Intro to SQL', 5, 80),
    course('course-big', 'React Basics', 25, 12)
  ]);
  mocks.countNewEnrollmentsByCourse.mockResolvedValue(new Map([['course-big', 7]]));
  mocks.listTeachingLearners.mockResolvedValue({
    items: [
      {
        fullname: 'Ben Learner',
        course: { id: 'course-big', title: 'React Basics' },
        progressPercent: 10,
        lastActivityAt: '2026-12-01T09:00:00.000Z',
        nudgeReason: 'failed_quiz',
        failedExercise: { id: 'exercise-1', title: 'Hooks quiz' },
        lastNudgedAt: null
      }
    ],
    pagination: { page: 1, limit: 10, total: 1, totalPages: 1 }
  });
  mocks.listGradingQueue.mockResolvedValue([
    {
      exerciseTitle: 'Project 1',
      courseTitle: 'React Basics',
      submittedAt: '2026-12-19T08:00:00.000Z',
      isLate: true,
      student: { fullname: 'Cara Learner' }
    }
  ]);
  mocks.listSubmissionHistory.mockResolvedValue({
    items: [
      {
        exerciseTitle: 'Quiz 1',
        courseTitle: 'Intro to SQL',
        total: 8,
        maxPoints: 10,
        gradedAt: '2026-12-17T08:00:00.000Z',
        student: { fullname: 'Dan Learner', username: 'dan' }
      }
    ],
    pagination: { page: 1, limit: 8, total: 1, totalPages: 1 }
  });
  mocks.listUpcomingSubmissions.mockResolvedValue([
    {
      title: 'Final project',
      courseTitle: 'React Basics',
      dueBy: '2026-12-24T00:00:00.000Z',
      submittedCount: 3,
      studentCount: 25
    }
  ]);
  mocks.listUpcomingTeachingSessions.mockResolvedValue([
    {
      title: 'Office hours',
      courseTitle: 'React Basics',
      lessonAt: '2026-12-22T15:00:00.000Z',
      registeredCount: 6,
      studentCount: 25,
      isLive: false
    }
  ]);
  mocks.getOrganizationHealth.mockResolvedValue({
    learners: 120,
    activeLearners: 60,
    activeLearnersThisWeek: 22,
    newLearnersThisMonth: 15,
    learnerSeries: [
      { day: '2026-11-21', learners: 100 },
      { day: '2026-12-20', learners: 120 }
    ],
    certificates: 9,
    completionRate: 30,
    averageProgress: 45,
    recentActivity: 210,
    courses: { total: 6, published: 5, drafts: 1 }
  });
  mocks.listOrganizationPeopleService.mockImplementation(async (_orgId: string, query: { role: string }) =>
    query.role === 'admins'
      ? { items: [person('Owner')], counts: { all: 3, students: 0, tutors: 2, admins: 1 } }
      : { items: [person('Tess'), person('Tom')], counts: { all: 3, students: 0, tutors: 2, admins: 1 } }
  );
});

describe('buildStaffAssistantContext', () => {
  it('gives a tutor the courses they teach and leaves out academy and team data', async () => {
    const context = await buildStaffAssistantContext({ orgId: ORG_ID, profileId: PROFILE_ID, role: 'tutor' });

    const tutorScope = { orgId: ORG_ID, profileId: PROFILE_ID, isOrgAdmin: false };
    expect(mocks.getTeachingStats).toHaveBeenCalledWith(tutorScope);
    expect(mocks.listTeachingCourses).toHaveBeenCalledWith(ORG_ID, PROFILE_ID, false);
    expect(mocks.listGradingQueue).toHaveBeenCalledWith(ORG_ID, PROFILE_ID, false);
    expect(mocks.listTeachingLearners).toHaveBeenCalledWith(
      tutorScope,
      expect.objectContaining({ filter: 'needs-nudge' })
    );
    expect(mocks.getOrganizationHealth).not.toHaveBeenCalled();
    expect(mocks.listOrganizationPeopleService).not.toHaveBeenCalled();

    expect(context.text).toContain('Staff member: Ada Tutor (tutor)');
    expect(context.text).toContain('Data covers: the courses this tutor teaches');
    expect(context.text).not.toContain('## Academy');
    expect(context.text).not.toContain('## Team');
    expect(context.text).toContain('Completion rate: 25% (20% a week ago)');
    expect(context.text).toContain(
      '- React Basics (SELF_PACED, published): 25 enrolled, 7 new in the last 30 days, 3 completed (12% completion)'
    );
    expect(context.text.indexOf('React Basics (SELF_PACED')).toBeLessThan(context.text.indexOf('Intro to SQL (SELF'));
    expect(context.text).toContain('Ben Learner in React Basics: 10% progress');
    expect(context.text).toContain('failed Hooks quiz twice without a pass');
    expect(context.text).toContain('- Cara Learner: Project 1 in React Basics, submitted 2026-12-19, late');
    expect(context.text).toContain('- Dan Learner: Quiz 1 in Intro to SQL, 8 of 10 points, graded 2026-12-17');
    expect(context.text).toContain('- Final project in React Basics: due 2026-12-24T00:00:00.000Z, 3 of 25 submitted');
    expect(context.text).toContain(
      '- Office hours in React Basics: starts 2026-12-22T15:00:00.000Z, 6 of 25 registered'
    );
    expect(context.usageCourseId).toBe('course-small');
  });

  it('gives an admin organization-wide data with academy health and the team', async () => {
    const context = await buildStaffAssistantContext({ orgId: ORG_ID, profileId: PROFILE_ID, role: 'admin' });

    expect(mocks.getTeachingStats).toHaveBeenCalledWith({ orgId: ORG_ID, profileId: PROFILE_ID, isOrgAdmin: true });
    expect(mocks.listTeachingCourses).toHaveBeenCalledWith(ORG_ID, PROFILE_ID, true);
    expect(mocks.getOrganizationHealth).toHaveBeenCalledWith(ORG_ID, PROFILE_ID);

    expect(context.text).toContain('Data covers: every course in the organization');
    expect(context.text).toContain('## Academy');
    expect(context.text).toContain('- Learners: 120, active in the last 30 days: 60, active in the last 7 days: 22');
    expect(context.text).toContain('- Learner total: 100 on 2026-11-21, 120 on 2026-12-20');
    expect(context.text).toContain('Admins (1):\n- Owner: 2 courses, last active 2026-12-18');
    expect(context.text).toContain('Tutors (2):\n- Tess: 2 courses');
  });

  it('reports no usage course when there are no courses', async () => {
    mocks.listTeachingCourses.mockResolvedValue([]);
    mocks.countNewEnrollmentsByCourse.mockResolvedValue(new Map());

    const context = await buildStaffAssistantContext({ orgId: ORG_ID, profileId: PROFILE_ID, role: 'tutor' });

    expect(context.usageCourseId).toBeNull();
    expect(context.text).toContain('## Courses (0 of 0, most enrolled first)\n- None');
  });
});

describe('streamStaffAssistantReply', () => {
  const messages = [
    { id: 'm1', role: 'user' as const, parts: [{ type: 'text' as const, text: 'Who needs a nudge?' }] }
  ];

  beforeEach(() => {
    mocks.enforceTokenBalance.mockReset().mockResolvedValue({ remaining: 1000 });
    mocks.recordTokenUsage.mockReset().mockResolvedValue(undefined);
    mocks.convertToModelMessages.mockReset().mockResolvedValue([{ role: 'user', content: 'Who needs a nudge?' }]);
    mocks.streamText.mockReset().mockReturnValue({ toUIMessageStreamResponse: () => new Response('stream') });
  });

  it('refuses a student before checking tokens or loading any data', async () => {
    await expect(
      streamStaffAssistantReply({ orgId: ORG_ID, profileId: PROFILE_ID, roleId: ROLE.STUDENT, messages })
    ).rejects.toMatchObject({ statusCode: 403, code: 'ORG_TEAM_NOT_AUTHORIZED' });

    expect(mocks.enforceTokenBalance).not.toHaveBeenCalled();
    expect(mocks.getTeachingStats).not.toHaveBeenCalled();
    expect(mocks.streamText).not.toHaveBeenCalled();
  });

  it('stops when the organization is out of tokens', async () => {
    mocks.enforceTokenBalance.mockRejectedValue(Object.assign(new Error('Token limit reached'), { statusCode: 402 }));

    await expect(
      streamStaffAssistantReply({ orgId: ORG_ID, profileId: PROFILE_ID, roleId: ROLE.TUTOR, messages })
    ).rejects.toMatchObject({ statusCode: 402 });
    expect(mocks.getTeachingStats).not.toHaveBeenCalled();
  });

  it('streams with the role prompt and the context first, and charges usage to the organization', async () => {
    const response = await streamStaffAssistantReply({
      orgId: ORG_ID,
      profileId: PROFILE_ID,
      roleId: ROLE.ADMIN,
      messages
    });

    expect(await response.text()).toBe('stream');
    expect(mocks.enforceTokenBalance).toHaveBeenCalledWith(ORG_ID);

    const options = mocks.streamText.mock.calls[0]![0];
    expect(options.system).toContain('academy assistant');
    expect(options.messages[0].content[0].text).toContain('# Staff Context');
    expect(options.messages[1]).toEqual({ role: 'user', content: 'Who needs a nudge?' });

    await options.onFinish({ totalUsage: { inputTokens: 1200, outputTokens: 300 } });

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(
      ORG_ID,
      PROFILE_ID,
      'course-small',
      { promptTokens: 1200, completionTokens: 300, totalTokens: 1500 },
      expect.any(String)
    );
  });
});
