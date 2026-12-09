import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@cio/db/queries/course', () => ({
  getCourseById: vi.fn(),
  getUpcomingSessionsForCourseIds: vi.fn()
}));
vi.mock('@cio/db/queries/cohort', () => ({
  listCohortCourseOverrides: vi.fn(),
  listCourseScheduleItems: vi.fn()
}));
vi.mock('@cio/email', () => ({ buildSessionIcs: vi.fn(() => 'ics') }));

import { getCourseById, getUpcomingSessionsForCourseIds } from '@cio/db/queries/course';
import { listCohortCourseOverrides, listCourseScheduleItems } from '@cio/db/queries/cohort';
import { buildSessionIcs } from '@cio/email';
import { getWelcomeSessionIcs } from '@api/services/course/session-invite';

const COURSE_ID = 'course-1';
const COHORT_COURSE_ID = 'link-b';
const PAST = '2020-01-01T10:00:00.000Z';
const SOON = '2099-01-01T10:00:00.000Z';
const LATER = '2099-02-01T10:00:00.000Z';

function lesson(id: string, lessonAt: string | null, callUrl: string | null) {
  return { id, title: `Lesson ${id}`, lessonAt, callUrl };
}

function override(lessonId: string, values: { lessonAt?: string; callUrl?: string }) {
  return { lessonId, lessonAt: values.lessonAt ?? null, callUrl: values.callUrl ?? null, clearedFields: [] };
}

describe('welcome email calendar invite', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getCourseById).mockResolvedValue([{ type: 'LIVE_CLASS' }] as never);
  });

  it("uses a later cohort's own upcoming session after the course's dates have passed", async () => {
    vi.mocked(listCourseScheduleItems).mockResolvedValue({
      lessons: [lesson('one', PAST, 'https://meet/course')],
      exercises: []
    } as never);
    vi.mocked(listCohortCourseOverrides).mockResolvedValue([override('one', { lessonAt: SOON })] as never);

    await expect(getWelcomeSessionIcs(COURSE_ID, COHORT_COURSE_ID)).resolves.toBe('ics');
    expect(buildSessionIcs).toHaveBeenCalledWith(
      expect.objectContaining({
        start: SOON,
        url: 'https://meet/course',
        uid: `session-one-${COHORT_COURSE_ID}@classroomio`
      })
    );
  });

  it("picks the cohort's earliest upcoming session, not the course's", async () => {
    vi.mocked(listCourseScheduleItems).mockResolvedValue({
      lessons: [lesson('one', SOON, 'https://meet/one'), lesson('two', LATER, 'https://meet/two')],
      exercises: []
    } as never);
    vi.mocked(listCohortCourseOverrides).mockResolvedValue([
      override('one', { lessonAt: '2099-03-01T10:00:00.000Z' })
    ] as never);

    await getWelcomeSessionIcs(COURSE_ID, COHORT_COURSE_ID);

    expect(buildSessionIcs).toHaveBeenCalledWith(
      expect.objectContaining({ start: LATER, uid: 'session-two@classroomio' })
    );
  });

  it('sends no invite when every session of the cohort is past', async () => {
    vi.mocked(listCourseScheduleItems).mockResolvedValue({
      lessons: [lesson('one', PAST, 'https://meet/one')],
      exercises: []
    } as never);
    vi.mocked(listCohortCourseOverrides).mockResolvedValue([] as never);

    await expect(getWelcomeSessionIcs(COURSE_ID, COHORT_COURSE_ID)).resolves.toBeUndefined();
    expect(buildSessionIcs).not.toHaveBeenCalled();
  });

  it("uses the course's next session for a student added directly", async () => {
    vi.mocked(getUpcomingSessionsForCourseIds).mockResolvedValue(
      new Map([
        [COURSE_ID, { lessonId: 'one', lessonTitle: 'Lesson one', lessonAt: SOON, callUrl: 'https://meet/one' }]
      ]) as never
    );

    await getWelcomeSessionIcs(COURSE_ID);

    expect(listCourseScheduleItems).not.toHaveBeenCalled();
    expect(buildSessionIcs).toHaveBeenCalledWith(
      expect.objectContaining({ start: SOON, uid: 'session-one@classroomio' })
    );
  });
});
