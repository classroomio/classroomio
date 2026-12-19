import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  authenticateKey: vi.fn(),
  authenticateOAuth: vi.fn(),
  assertCourseTeamAccess: vi.fn(),
  assertLessonInCourse: vi.fn(),
  getCourseById: vi.fn(),
  getLessonVideo: vi.fn(),
  approveVideo: vi.fn(),
  unapproveVideo: vi.fn(),
  deleteVideo: vi.fn(),
  prepareVideo: vi.fn(),
  requireService: vi.fn()
}));

vi.mock('@api/services/organization/automation-key', () => ({
  authenticateOrganizationApiKeyService: mocks.authenticateKey,
  organizationApiKeyHasScopes: (keyScopes: string[], requiredScopes: string[]) =>
    requiredScopes.every((scope) => keyScopes.includes(scope)),
  touchOrganizationApiKeyLastUsedService: vi.fn()
}));
vi.mock('@api/services/oauth/oauth', () => ({
  authenticateOAuthAccessTokenService: mocks.authenticateOAuth
}));
vi.mock('@api/services/v1/shared', () => ({
  assertCourseTeamAccess: mocks.assertCourseTeamAccess,
  assertLessonInCourse: mocks.assertLessonInCourse
}));
vi.mock('@cio/db/queries/course', () => ({ getCourseById: mocks.getCourseById }));
vi.mock('@api/services/lesson-video/read', () => ({
  getLessonVideoForLesson: mocks.getLessonVideo,
  approveLessonVideo: mocks.approveVideo,
  unapproveLessonVideo: mocks.unapproveVideo,
  deleteLessonVideo: mocks.deleteVideo
}));
vi.mock('@api/services/lesson-video/generate', () => ({ prepareLessonVideo: mocks.prepareVideo }));
vi.mock('@api/services/lesson-video/config', () => ({
  LESSON_VIDEO_PROTOCOL_PATH: '/api/lesson-video',
  requireLessonVideoService: mocks.requireService
}));

import { AppError } from '@cio/utils/errors';
import { Hono } from '@api/utils/hono';
import { automationKeyOrOAuthMiddleware } from '@api/middlewares/automation-key-or-oauth';
import { publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { v1CourseLessonVideoRouter } from '@api/routes/v1/courses/lesson-video';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '22222222-2222-4222-8222-222222222222';
const LESSON_ID = '33333333-3333-4333-8333-333333333333';
const KEY_CREATOR_ID = '44444444-4444-4444-8444-444444444444';
const VIDEO_PATH = `/public-api/v1/courses/${COURSE_ID}/lessons/${LESSON_ID}/video`;
const ROUTES: [string, string][] = [
  ['GET', ''],
  ['POST', ''],
  ['POST', '/approve'],
  ['POST', '/unpublish'],
  ['DELETE', '']
];

const serverKey = {
  id: 'key-1',
  type: 'api',
  organizationId: ORG_ID,
  createdByProfileId: KEY_CREATOR_ID,
  scopes: ['public_api:*']
};

const video = {
  videoId: 'video-1',
  status: 'draft',
  language: 'en',
  playerOrigin: 'https://video.example.com',
  createdAt: '2026-12-19T09:00:00.000Z',
  updatedAt: '2026-12-19T09:00:00.000Z',
  playback: { token: 'token-1', playerUrl: 'https://video.example.com/player/v1/player.js', expiresAt: 'e' }
};

function buildApp() {
  const v1 = new Hono()
    .use('*', automationKeyOrOAuthMiddleware)
    .use('*', publicApiScopesMiddleware)
    .route('/courses/:courseId/lessons/:lessonId/video', v1CourseLessonVideoRouter);

  return new Hono().route('/public-api/v1', v1);
}

function request(method: string, headers: Record<string, string> = {}, body?: unknown) {
  return buildApp().request(VIDEO_PATH, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

describe('lesson video public API caller boundary', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.requireService.mockReturnValue({
      serviceUrl: 'https://video.example.com',
      serviceKey: 'service-key',
      playerOrigin: 'https://video.example.com'
    });
    mocks.assertCourseTeamAccess.mockResolvedValue(undefined);
    mocks.assertLessonInCourse.mockResolvedValue({ id: LESSON_ID, title: 'Photosynthesis' });
    mocks.getCourseById.mockResolvedValue([{ id: COURSE_ID, title: 'Biology 101' }]);
    mocks.getLessonVideo.mockResolvedValue(video);
  });

  it.each([
    ['an org member', 'better-auth.session_token=member-session'],
    ['an org admin', 'better-auth.session_token=admin-session'],
    ['a user of another organization', 'better-auth.session_token=outsider-session']
  ])('rejects a session cookie from %s on every route', async (_caller, cookie) => {
    for (const [method, suffix] of ROUTES) {
      const response = await buildApp().request(`${VIDEO_PATH}${suffix}`, {
        method,
        headers: { cookie, 'content-type': 'application/json' },
        ...(method === 'POST' && !suffix ? { body: JSON.stringify({ language: 'en', theme: 'chalkboard' }) } : {})
      });

      expect(response.status, `${method} ${suffix || '/'} accepted a session`).toBe(401);
    }

    expect(mocks.getLessonVideo).not.toHaveBeenCalled();
    expect(mocks.prepareVideo).not.toHaveBeenCalled();
    expect(mocks.approveVideo).not.toHaveBeenCalled();
    expect(mocks.unapproveVideo).not.toHaveBeenCalled();
    expect(mocks.deleteVideo).not.toHaveBeenCalled();
  });

  it('accepts a server key and takes the organization from the key, not the body or a header', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);

    const response = await request('GET', {
      Authorization: 'Bearer cio_api_abc',
      cookie: 'better-auth.session_token=admin-session',
      'cio-org-id': 'other'
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: video });
    expect(mocks.getLessonVideo).toHaveBeenCalledWith(
      expect.objectContaining({ organizationId: ORG_ID, lessonId: LESSON_ID, courseId: COURSE_ID, viewer: 'team' })
    );
  });

  it('proves the course belongs to the key organization and the lesson belongs to the course', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.assertCourseTeamAccess.mockRejectedValue(new AppError('Forbidden', 'FORBIDDEN', 403));

    const response = await request('GET', { Authorization: 'Bearer cio_api_abc' });

    expect(response.status).toBe(403);
    expect(mocks.assertCourseTeamAccess).toHaveBeenCalledWith(ORG_ID, KEY_CREATOR_ID, COURSE_ID);
    expect(mocks.getLessonVideo).not.toHaveBeenCalled();
  });

  it('refuses a lesson that is not in the course', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.assertLessonInCourse.mockRejectedValue(new AppError('Lesson not found', 'LESSON_NOT_FOUND', 404));

    expect((await request('GET', { Authorization: 'Bearer cio_api_abc' })).status).toBe(404);
    expect(mocks.getLessonVideo).not.toHaveBeenCalled();
  });

  it('answers 501 with the protocol location when no video service is configured', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.requireService.mockImplementation(() => {
      throw new AppError(
        'Explain as video is not configured on this instance. Set LESSON_VIDEO_SERVICE_URL and LESSON_VIDEO_SERVICE_KEY.',
        'LESSON_VIDEO_UNAVAILABLE',
        501
      );
    });

    const response = await request('GET', { Authorization: 'Bearer cio_api_abc' });
    const payload = (await response.json()) as { code: string; error: string };

    expect(response.status).toBe(501);
    expect(payload.code).toBe('LESSON_VIDEO_UNAVAILABLE');
    expect(payload.error).toContain('LESSON_VIDEO_SERVICE_URL');
    expect(mocks.assertCourseTeamAccess).not.toHaveBeenCalled();
  });

  it('approves the video for the caller organization', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.approveVideo.mockResolvedValue({ ...video, status: 'published' });

    const response = await buildApp().request(`${VIDEO_PATH}/approve?language=en`, {
      method: 'POST',
      headers: { Authorization: 'Bearer cio_api_abc' }
    });

    expect(response.status).toBe(200);
    expect(mocks.approveVideo).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      lessonId: LESSON_ID,
      language: 'en',
      viewer: 'team'
    });
  });

  it('unpublishes the video for the caller organization', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.unapproveVideo.mockResolvedValue(video);

    const response = await buildApp().request(`${VIDEO_PATH}/unpublish?language=en`, {
      method: 'POST',
      headers: { Authorization: 'Bearer cio_api_abc' }
    });

    expect(response.status).toBe(200);
    expect(mocks.unapproveVideo).toHaveBeenCalledWith({
      organizationId: ORG_ID,
      lessonId: LESSON_ID,
      language: 'en',
      viewer: 'team'
    });
  });

  it('deletes the video for the caller organization', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.deleteVideo.mockResolvedValue({ videoId: 'video-1', deleted: true });

    const response = await buildApp().request(`${VIDEO_PATH}?language=en`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer cio_api_abc' }
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true, data: { videoId: 'video-1', deleted: true } });
    expect(mocks.deleteVideo).toHaveBeenCalledWith({ organizationId: ORG_ID, lessonId: LESSON_ID, language: 'en' });
  });

  it('returns the generated video reference as one JSON document with stream=false', async () => {
    mocks.authenticateKey.mockResolvedValue(serverKey);
    mocks.prepareVideo.mockResolvedValue({
      cached: true,
      contentHash: 'hash-1',
      event: { event: 'done', data: { videoId: 'video-1', status: 'draft', cached: true, playback: video.playback } }
    });

    const response = await request(
      'POST',
      { Authorization: 'Bearer cio_api_abc' },
      { language: 'en', theme: 'chalkboard' }
    );

    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const json = await buildApp().request(`${VIDEO_PATH}?stream=false`, {
      method: 'POST',
      headers: { Authorization: 'Bearer cio_api_abc', 'content-type': 'application/json' },
      body: JSON.stringify({ language: 'en', theme: 'chalkboard' })
    });

    expect(json.status).toBe(200);
    expect(await json.json()).toMatchObject({
      success: true,
      data: { videoId: 'video-1', status: 'draft', language: 'en', cached: true }
    });
  });
});
