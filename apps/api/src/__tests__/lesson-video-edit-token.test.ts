import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  session: { user: null as { id: string } | null },
  teamMember: vi.fn(),
  getOrgIdByCourseId: vi.fn(),
  getCourseById: vi.fn(),
  getLessonById: vi.fn(),
  getLatestRef: vi.fn(),
  getRefByVideoId: vi.fn(),
  createEditToken: vi.fn()
}));

vi.mock('@api/middlewares/auth', () => ({
  authMiddleware: async (
    c: { set: (key: string, value: unknown) => void; json: (body: unknown, status: 401) => Response },
    next: () => Promise<void>
  ) => {
    if (!mocks.session.user) return c.json({ success: false, error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    c.set('user', mocks.session.user);

    await next();
  }
}));

vi.mock('@cio/db/queries/group', () => ({ isCourseTeamMemberOrOrgAdmin: mocks.teamMember }));
vi.mock('@cio/db/queries/course', () => ({
  getOrgIdByCourseId: mocks.getOrgIdByCourseId,
  getCourseById: mocks.getCourseById
}));
vi.mock('@cio/db/queries/lesson', () => ({
  getLessonById: mocks.getLessonById,
  getLessonRowById: mocks.getLessonById,
  getLessonVideoRefs: vi.fn(),
  listWrittenLessonBlocks: vi.fn()
}));
vi.mock('@cio/db/queries/lesson-video-ref', () => ({
  getLatestLessonVideoRef: mocks.getLatestRef,
  getLessonVideoRefByServiceVideoId: mocks.getRefByVideoId
}));
vi.mock('@api/services/lesson-video/config', () => ({
  requireLessonVideoService: () => ({
    serviceUrl: 'https://video.test',
    serviceKey: 'key',
    playerOrigin: 'https://video.test'
  }),
  getLessonVideoServiceConfig: () => ({
    serviceUrl: 'https://video.test',
    serviceKey: 'key',
    playerOrigin: 'https://video.test'
  })
}));
vi.mock('@api/services/lesson-video/service-client', () => ({
  createEditToken: mocks.createEditToken,
  createPlayback: vi.fn(),
  deleteVideo: vi.fn(),
  publishVideo: vi.fn(),
  unpublishVideo: vi.fn()
}));

import { Hono } from '@api/utils/hono';
import { lessonVideoRouter } from '@api/routes/course/lesson-video';

const COURSE_ID = '11111111-1111-4111-8111-111111111111';
const LESSON_ID = '33333333-3333-4333-8333-333333333333';
const ORGANIZATION_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_ORGANIZATION_ID = '44444444-4444-4444-8444-444444444444';

const app = new Hono().route('/course/:courseId/lesson', lessonVideoRouter);

function editTokenRequest(headers: Record<string, string> = {}, query = 'language=en') {
  return app.request(
    `/course/${COURSE_ID}/lesson/${LESSON_ID}/explain-video/edit-token?${query}`,
    { method: 'POST', headers },
    {}
  );
}

function editTokenJwt(expiresAt: number): string {
  const payload = Buffer.from(JSON.stringify({ kind: 'edit', exp: expiresAt })).toString('base64url');

  return `v1.${payload}.signature`;
}

describe('POST explain-video/edit-token', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.session.user = { id: 'user-1' };
    mocks.teamMember.mockResolvedValue(true);
    mocks.getOrgIdByCourseId.mockResolvedValue(ORGANIZATION_ID);
    mocks.getCourseById.mockResolvedValue([{ id: COURSE_ID, title: 'Course' }]);
    mocks.getLessonById.mockResolvedValue({ id: LESSON_ID, courseId: COURSE_ID, title: 'Lesson', content: null });
    mocks.getLatestRef.mockResolvedValue({
      serviceVideoId: 'video-1',
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      ownerId: LESSON_ID,
      language: 'en',
      status: 'published'
    });
    mocks.createEditToken.mockResolvedValue({ token: editTokenJwt(1_797_752_961) });
  });

  it('issues a short-lived edit token to a course team member', async () => {
    const response = await editTokenRequest();
    const body = (await response.json()) as { data: { token: string; expiresAt: string } };

    expect(response.status).toBe(200);
    expect(body.data.token).toBe(editTokenJwt(1_797_752_961));
    expect(body.data.expiresAt).toBe(new Date(1_797_752_961_000).toISOString());
    expect(mocks.createEditToken).toHaveBeenCalledWith(expect.anything(), { videoId: 'video-1' });
  });

  it('issues it for the video on screen, not for a newer one', async () => {
    mocks.getRefByVideoId.mockResolvedValue({
      serviceVideoId: 'video-seen',
      organizationId: ORGANIZATION_ID,
      lessonId: LESSON_ID,
      ownerId: LESSON_ID
    });

    const response = await editTokenRequest({}, 'language=en&videoId=video-seen');

    expect(response.status).toBe(200);
    expect(mocks.createEditToken).toHaveBeenCalledWith(expect.anything(), { videoId: 'video-seen' });
  });

  it('refuses a video of another lesson', async () => {
    mocks.getRefByVideoId.mockResolvedValue({
      serviceVideoId: 'video-other',
      organizationId: ORGANIZATION_ID,
      lessonId: 'another-lesson',
      ownerId: 'another-lesson'
    });

    const response = await editTokenRequest({}, 'language=en&videoId=video-other');

    expect(response.status).toBe(404);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });

  it('rejects a signed-out caller', async () => {
    mocks.session.user = null;

    const response = await editTokenRequest();

    expect(response.status).toBe(401);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });

  it('rejects a course member who is neither a tutor nor an admin of the course', async () => {
    mocks.teamMember.mockResolvedValue(false);

    const response = await editTokenRequest();

    expect(response.status).toBe(403);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });

  it('rejects an admin of another organization', async () => {
    mocks.teamMember.mockResolvedValue(false);

    const response = await editTokenRequest({ 'cio-org-id': OTHER_ORGANIZATION_ID });

    expect(response.status).toBe(403);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });

  it('refuses a session asking for the course through another organization header', async () => {
    const response = await editTokenRequest({ 'cio-org-id': OTHER_ORGANIZATION_ID });

    expect(response.status).toBe(404);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });

  it('answers 404 when the lesson has no video yet', async () => {
    mocks.getLatestRef.mockResolvedValue(null);

    const response = await editTokenRequest();

    expect(response.status).toBe(404);
    expect(mocks.createEditToken).not.toHaveBeenCalled();
  });
});
