import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getGradableCoursesInOrg: vi.fn(),
  isCourseStudent: vi.fn(),
  recordLearnerNudge: vi.fn(),
  recordLearnerMessage: vi.fn(),
  notifyLearnerNudged: vi.fn(),
  notifyLearnerMessaged: vi.fn()
}));

vi.mock('@cio/db/queries/submission/grading-queue', () => ({
  getGradableCoursesInOrg: mocks.getGradableCoursesInOrg
}));
vi.mock('@cio/db/queries/teaching/nudge', () => ({
  isCourseStudent: mocks.isCourseStudent,
  recordLearnerNudge: mocks.recordLearnerNudge,
  recordLearnerMessage: mocks.recordLearnerMessage
}));
vi.mock('@cio/core/services/notification/staff-events', () => ({
  notifyLearnerNudged: mocks.notifyLearnerNudged,
  notifyLearnerMessaged: mocks.notifyLearnerMessaged
}));

import { nudgeLearner, NUDGE_INTERVAL_HOURS } from '@api/services/account/teaching-insights';

const scope = { orgId: 'org-1', profileId: 'tutor-1', isOrgAdmin: false };
const input = { courseId: '11111111-1111-4111-8111-111111111111', profileId: '22222222-2222-4222-8222-222222222222' };

describe('nudgeLearner', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getGradableCoursesInOrg.mockResolvedValue([{ id: input.courseId }]);
    mocks.isCourseStudent.mockResolvedValue(true);
  });

  it('records the nudge, notifies the learner and reports when the next nudge is allowed', async () => {
    const createdAt = new Date().toISOString();
    mocks.recordLearnerNudge.mockResolvedValue({ created: true, nudge: { id: 'nudge-1', createdAt } });

    const result = await nudgeLearner(scope, input);

    const { windowStart } = mocks.recordLearnerNudge.mock.calls[0]![0];
    expect(Date.now() - windowStart.getTime()).toBeGreaterThanOrEqual(NUDGE_INTERVAL_HOURS * 60 * 60 * 1000 - 1000);
    expect(mocks.notifyLearnerNudged).toHaveBeenCalledWith({
      organizationId: 'org-1',
      courseId: input.courseId,
      learnerProfileId: input.profileId,
      actorProfileId: 'tutor-1',
      nudgeId: 'nudge-1'
    });
    expect(result.nudgedAt).toBe(createdAt);
    expect(new Date(result.nextNudgeAt!).getTime() - new Date(createdAt).getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('refuses a second nudge inside the window with NUDGE_RATE_LIMITED and sends nothing', async () => {
    mocks.recordLearnerNudge.mockResolvedValue({ created: false, lastNudgedAt: new Date().toISOString() });

    await expect(nudgeLearner(scope, input)).rejects.toMatchObject({ code: 'NUDGE_RATE_LIMITED', statusCode: 429 });
    expect(mocks.notifyLearnerNudged).not.toHaveBeenCalled();
  });

  it('refuses a course the caller does not teach', async () => {
    mocks.getGradableCoursesInOrg.mockResolvedValue([]);

    await expect(nudgeLearner(scope, input)).rejects.toMatchObject({ statusCode: 403 });
    expect(mocks.recordLearnerNudge).not.toHaveBeenCalled();
  });

  it('refuses a learner who is not a student in the course', async () => {
    mocks.isCourseStudent.mockResolvedValue(false);

    await expect(nudgeLearner(scope, input)).rejects.toMatchObject({
      code: 'LEARNER_NOT_IN_COURSE',
      statusCode: 404
    });
    expect(mocks.recordLearnerNudge).not.toHaveBeenCalled();
  });

  describe('with a message', () => {
    const messageInput = { ...input, message: 'Great work on the last quiz.' };

    beforeEach(() => {
      mocks.recordLearnerNudge.mockResolvedValue({ created: false, lastNudgedAt: new Date().toISOString() });
    });

    it('sends the message even when a reminder went out inside the 24-hour window', async () => {
      const createdAt = new Date().toISOString();
      mocks.recordLearnerMessage.mockResolvedValue({ id: 'nudge-2', createdAt });

      const result = await nudgeLearner(scope, messageInput);

      expect(mocks.recordLearnerNudge).not.toHaveBeenCalled();
      expect(result).toEqual({
        courseId: input.courseId,
        profileId: input.profileId,
        nudgedAt: createdAt,
        nextNudgeAt: null
      });
    });

    it('stores the message and refers the notification to it', async () => {
      mocks.recordLearnerMessage.mockResolvedValue({ id: 'nudge-2', createdAt: new Date().toISOString() });

      await nudgeLearner(scope, messageInput);

      expect(mocks.recordLearnerMessage).toHaveBeenCalledWith({
        organizationId: 'org-1',
        courseId: input.courseId,
        learnerProfileId: input.profileId,
        nudgedByProfileId: 'tutor-1',
        message: 'Great work on the last quiz.'
      });
      expect(mocks.notifyLearnerMessaged).toHaveBeenCalledWith({
        organizationId: 'org-1',
        courseId: input.courseId,
        learnerProfileId: input.profileId,
        actorProfileId: 'tutor-1',
        nudgeId: 'nudge-2'
      });
      expect(mocks.notifyLearnerNudged).not.toHaveBeenCalled();
    });

    it('still rate limits a plain nudge after a message', async () => {
      mocks.recordLearnerMessage.mockResolvedValue({ id: 'nudge-2', createdAt: new Date().toISOString() });
      await nudgeLearner(scope, messageInput);

      await expect(nudgeLearner(scope, input)).rejects.toMatchObject({ code: 'NUDGE_RATE_LIMITED', statusCode: 429 });
      expect(mocks.notifyLearnerNudged).not.toHaveBeenCalled();
    });

    it('refuses a course the caller does not teach', async () => {
      mocks.getGradableCoursesInOrg.mockResolvedValue([]);

      await expect(nudgeLearner(scope, messageInput)).rejects.toMatchObject({ statusCode: 403 });
      expect(mocks.recordLearnerMessage).not.toHaveBeenCalled();
      expect(mocks.notifyLearnerMessaged).not.toHaveBeenCalled();
    });
  });
});
