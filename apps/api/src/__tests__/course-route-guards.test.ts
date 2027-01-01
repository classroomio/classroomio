import { describe, expect, it } from 'vitest';

import { courseRouter } from '@api/routes/course/course';

type TRoute = { key: string; method: string; path: string; guards: string[] };

const COURSE_SCOPED_PREFIX = '/:courseId/';
const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/** Guards that admit fewer people than "any member of the course in the URL". */
const NARROW_GUARDS = new Set([
  'courseTeamMemberMiddleware',
  'courseTeamMemberOrAutomationKey',
  'courseGraderMiddleware',
  'orgAdminMiddleware',
  'orgTeamMemberMiddleware',
  'lessonCommentAuthorOrTeam',
  'newsfeedCommentAuthorOnlyMiddleware',
  'newsfeedCommentAuthorOrTeamMiddleware'
]);

/** Writes a student is meant to make, each guarded by course membership alone. */
const STUDENT_WRITE_ROUTES = new Set([
  'POST /:courseId/enroll',
  'POST /:courseId/payment-request',
  'POST /:courseId/download/certificate',
  'POST /:courseId/download/certificate/png',
  'POST /:courseId/certificate/request',
  'POST /:courseId/download/content',
  'POST /:courseId/lesson/download/pdf',
  'POST /:courseId/lesson/:lessonId/comment',
  'POST /:courseId/lesson/:lessonId/dig-deeper/questions',
  'POST /:courseId/lesson/:lessonId/dig-deeper/questions/:questionId/video',
  'PUT /:courseId/lesson/:lessonId/completion',
  'PUT /:courseId/lesson/:lessonId/watch-progress',
  'POST /:courseId/exercise/:exerciseId/submission',
  'POST /:courseId/exercise/:exerciseId/question/:questionId/video-recording/upload/init',
  'POST /:courseId/exercise/:exerciseId/question/:questionId/video-recording/upload/complete',
  'PUT /:courseId/newsfeed/:feedId/react',
  'POST /:courseId/newsfeed/:feedId/comment',
  'POST /:courseId/activity/:activityId/launch'
]);

/** A route naming one of these ids must run the middleware that checks the id belongs to `:courseId`. */
const ID_BINDING_MIDDLEWARE: Record<string, string> = {
  sectionId: 'sectionInCourseMiddleware',
  lessonId: 'lessonInCourseMiddleware',
  exerciseId: 'exerciseInCourseMiddleware'
};

/**
 * Other id params, each with where it is checked against `:courseId`. A new param fails the test until someone
 * records here how it is bound.
 */
const SERVICE_BOUND_ID_PARAMS: Record<string, string> = {
  commentId: 'lessonCommentAuthorOrTeam or the newsfeed comment author middlewares',
  feedId: 'newsfeed queries filter on course_id',
  memberId: 'course people queries filter on the course group',
  submissionId: 'submission services resolve the submission through the course',
  inviteId: 'invite services filter on course_id',
  placementId: 'lesson block services filter on the lesson',
  blockId: 'lesson block services filter on the lesson',
  questionId:
    'video recording services check the question against the exercise; lesson video question queries filter on course_id',
  followUpId: 'lesson video follow-up queries filter on course_id or on the lesson',
  jobId: 'job status is keyed by the queue job, not course data',
  templateId: 'course template routes are guarded by orgAdminMiddleware',
  profileId: 'compliance history requires the learner to be a member of the course',
  userId: 'getUserCourseAnalytics requires the user to be a member of the course',
  certificateId: 'certificate manage services reject a certificate whose course_id is not the course in the URL',
  activityId: 'activity services load the activity with getActivity(courseId, activityId)',
  assetId: 'html page services resolve the page in the lesson organization library and 404 for any other organization'
};

function listCourseRoutes(): TRoute[] {
  const routes = new Map<string, TRoute>();

  for (const route of courseRouter.routes) {
    if (route.method === 'ALL') {
      continue;
    }

    const key = `${route.method} ${route.path}`;
    const entry = routes.get(key) ?? { key, method: route.method, path: route.path, guards: [] };
    entry.guards.push(route.handler.name);
    routes.set(key, entry);
  }

  return [...routes.values()].filter((route) => route.path.startsWith(COURSE_SCOPED_PREFIX));
}

function idParams(path: string): string[] {
  return [...path.matchAll(/:(\w+Id)\b/g)].map((match) => match[1]).filter((param) => param !== 'courseId');
}

describe('course route guards', () => {
  const routes = listCourseRoutes();

  it('finds the course routes it checks', () => {
    expect(routes.length).toBeGreaterThan(50);
  });

  it('limits every course write to the course team, an author or a listed student action', () => {
    const unguardedWrites = routes
      .filter((route) => !READ_METHODS.has(route.method))
      .filter((route) => !STUDENT_WRITE_ROUTES.has(route.key))
      .filter((route) => !route.guards.some((guard) => NARROW_GUARDS.has(guard)))
      .map((route) => route.key);

    expect(unguardedWrites).toEqual([]);
  });

  it('checks that every section, lesson and exercise id belongs to the course in the URL', () => {
    const unboundRoutes = routes.flatMap((route) =>
      idParams(route.path)
        .filter((param) => param in ID_BINDING_MIDDLEWARE)
        .filter((param) => !route.guards.includes(ID_BINDING_MIDDLEWARE[param]))
        .map((param) => `${route.key} (${param})`)
    );

    expect(unboundRoutes).toEqual([]);
  });

  it('records how every other id param is bound to the course', () => {
    const unknownParams = routes.flatMap((route) =>
      idParams(route.path)
        .filter((param) => !(param in ID_BINDING_MIDDLEWARE) && !(param in SERVICE_BOUND_ID_PARAMS))
        .map((param) => `${route.key} (${param})`)
    );

    expect(unknownParams).toEqual([]);
  });

  it('keeps the student write list free of stale entries', () => {
    const routeKeys = new Set(routes.map((route) => route.key));
    const staleEntries = [...STUDENT_WRITE_ROUTES].filter((key) => !routeKeys.has(key));

    expect(staleEntries).toEqual([]);
  });
});
