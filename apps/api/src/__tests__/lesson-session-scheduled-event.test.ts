import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getLessonById: vi.fn(),
  updateLesson: vi.fn(),
  skipActiveReminderDeliveriesForLesson: vi.fn(),
  emitCourseWebhookEvent: vi.fn()
}));

vi.mock('@cio/db/queries/lesson', () => ({
  getLessonById: mocks.getLessonById,
  getLessonRowById: vi.fn(),
  updateLesson: mocks.updateLesson
}));

vi.mock('@cio/db/queries/course', () => ({
  getCourseSectionById: vi.fn(),
  skipActiveReminderDeliveriesForLesson: mocks.skipActiveReminderDeliveriesForLesson,
  touchCourseUpdatedAt: vi.fn()
}));

vi.mock('@cio/db/drizzle', () => ({
  db: { transaction: vi.fn(async (callback: (tx: unknown) => unknown) => callback({})) }
}));

vi.mock('@cio/db/queries/assets', () => ({ deleteAssetUsagesByTarget: vi.fn() }));
vi.mock('@cio/db/queries/block', () => ({ listLessonBlockRows: vi.fn() }));

vi.mock('@cio/core/services/block/legacy-content', () => ({
  applyLegacyLessonContent: vi.fn(),
  attachBlocksToLesson: vi.fn(async (row: unknown) => row),
  attachBlocksToLessons: vi.fn(),
  splitLegacyContent: (data: Record<string, unknown>) => ({ patch: {}, rest: data })
}));

vi.mock('@cio/core/utils/redis/analytics-cache', () => ({ invalidateAnalyticsCourseStructure: vi.fn() }));
vi.mock('@cio/core/services/webhook/emit', () => ({ emitCourseWebhookEvent: mocks.emitCourseWebhookEvent }));
vi.mock('@cio/core/services/posthog', () => ({ captureCourseEvent: vi.fn() }));

import { DEFAULT_SESSION_DURATION_MINUTES, getLiveSessionEndsAt } from '@cio/utils/functions/live-session';
import { updateLessonService } from '@cio/core/services/lesson/lesson';

const LESSON_ID = 'lesson-1';
const COURSE_ID = 'course-1';

function lessonRow(overrides: Record<string, unknown> = {}) {
  return {
    id: LESSON_ID,
    courseId: COURSE_ID,
    title: 'Week 1',
    slug: 'week-1',
    sectionId: null,
    lessonAt: '2026-11-01 10:00:00+00',
    callUrl: 'https://meet.example.com/abc',
    sessionDurationMinutes: 90,
    ...overrides
  };
}

describe('lesson.session.scheduled timing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('reports the start, previous start, length and end time in UTC when a session moves', async () => {
    mocks.getLessonById.mockResolvedValue(lessonRow());
    mocks.updateLesson.mockResolvedValue(lessonRow({ lessonAt: '2026-11-08 12:00:00+02' }));

    await updateLessonService(LESSON_ID, { lessonAt: '2026-11-08T10:00:00.000Z' });

    expect(mocks.emitCourseWebhookEvent).toHaveBeenCalledWith(
      COURSE_ID,
      'lesson.session.scheduled',
      expect.objectContaining({
        startsAt: '2026-11-08T10:00:00.000Z',
        previousStartsAt: '2026-11-01T10:00:00.000Z',
        durationMinutes: 90,
        endsAt: '2026-11-08T11:30:00.000Z'
      })
    );
    expect(mocks.skipActiveReminderDeliveriesForLesson).toHaveBeenCalledWith(LESSON_ID, 'lesson_rescheduled');
  });

  it('uses the default length when the lesson has none', async () => {
    mocks.getLessonById.mockResolvedValue(lessonRow({ sessionDurationMinutes: null }));
    mocks.updateLesson.mockResolvedValue(
      lessonRow({ sessionDurationMinutes: null, callUrl: 'https://meet.example.com/new' })
    );

    await updateLessonService(LESSON_ID, { callUrl: 'https://meet.example.com/new' });
    const defaultEndsAt = getLiveSessionEndsAt('2026-11-01T10:00:00.000Z', DEFAULT_SESSION_DURATION_MINUTES);

    expect(mocks.emitCourseWebhookEvent).toHaveBeenCalledWith(
      COURSE_ID,
      'lesson.session.scheduled',
      expect.objectContaining({ durationMinutes: DEFAULT_SESSION_DURATION_MINUTES, endsAt: defaultEndsAt })
    );
  });

  it('sends the event without skipping reminders when only the length changes', async () => {
    mocks.getLessonById.mockResolvedValue(lessonRow());
    mocks.updateLesson.mockResolvedValue(lessonRow({ sessionDurationMinutes: 45 }));

    await updateLessonService(LESSON_ID, { sessionDurationMinutes: 45 });

    expect(mocks.emitCourseWebhookEvent).toHaveBeenCalledWith(
      COURSE_ID,
      'lesson.session.scheduled',
      expect.objectContaining({
        startsAt: '2026-11-01T10:00:00.000Z',
        previousStartsAt: '2026-11-01T10:00:00.000Z',
        durationMinutes: 45,
        endsAt: '2026-11-01T10:45:00.000Z'
      })
    );
    expect(mocks.skipActiveReminderDeliveriesForLesson).not.toHaveBeenCalled();
  });

  it('sends an empty start when the session time is removed', async () => {
    mocks.getLessonById.mockResolvedValue(lessonRow());
    mocks.updateLesson.mockResolvedValue(lessonRow({ lessonAt: null }));

    await updateLessonService(LESSON_ID, { lessonAt: null });

    expect(mocks.emitCourseWebhookEvent).toHaveBeenCalledWith(
      COURSE_ID,
      'lesson.session.scheduled',
      expect.objectContaining({ startsAt: null, previousStartsAt: '2026-11-01T10:00:00.000Z', endsAt: null })
    );
  });

  it('sends nothing when the length changes on a lesson with no session', async () => {
    mocks.getLessonById.mockResolvedValue(lessonRow({ lessonAt: null }));
    mocks.updateLesson.mockResolvedValue(lessonRow({ lessonAt: null, sessionDurationMinutes: 45 }));

    await updateLessonService(LESSON_ID, { sessionDurationMinutes: 45 });

    expect(mocks.emitCourseWebhookEvent).not.toHaveBeenCalled();
  });
});
