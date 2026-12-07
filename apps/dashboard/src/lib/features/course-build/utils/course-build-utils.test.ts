import { describe, expect, it } from 'vitest';

import {
  buildHeadingKey,
  canRetryCourseBuild,
  courseBuildCardBodyKey,
  courseBasisKey,
  courseProgress,
  createdCourseIds,
  hasUnlistedReadyCourse,
  isOutlineBuild,
  outlineReasonKey,
  gateReasonKey,
  showsCourseBuildCard,
  isCourseBuildActive,
  planningStep,
  readyCourseIds,
  sourceLabel
} from './course-build-utils';
import type { CourseBuildCourse, CourseBuildSource, CourseBuildSummary } from './types';

function course(overrides: Partial<CourseBuildCourse>): CourseBuildCourse {
  return {
    id: 'c1',
    title: 'Work orders',
    status: 'PLANNED',
    sectionsWritten: 0,
    sectionsTotal: 6,
    courseId: null,
    basis: 'documentation',
    ...overrides
  };
}

function build(overrides: Partial<CourseBuildSummary>): CourseBuildSummary {
  return {
    id: 'b1',
    status: 'RUNNING',
    stage: 'read',
    createdAt: '2026-11-20T00:00:00.000Z',
    finishedAt: null,
    gateReason: null,
    sources: [],
    courses: [],
    ...overrides
  };
}

describe('course build helpers', () => {
  it('counts the section being written, never past the last one', () => {
    expect(courseProgress(course({ status: 'WRITING', sectionsWritten: 2 }))).toEqual({
      key: 'course_build.course_status.writing',
      current: 3,
      total: 6
    });
    expect(courseProgress(course({ status: 'WRITING', sectionsWritten: 6 }))).toMatchObject({ current: 6 });
    expect(courseProgress(course({ status: 'EXPORTING' })).key).toBe('course_build.course_status.checking');
  });

  it('heads the build by where it stands', () => {
    expect(buildHeadingKey(build({ stage: 'read' }))).toBe('course_build.heading.reading');
    expect(buildHeadingKey(build({ stage: 'plan' }))).toBe('course_build.heading.planning');
    expect(buildHeadingKey(build({ stage: 'write', courses: [course({})] }))).toBe('course_build.heading.writing');
    expect(buildHeadingKey(build({ status: 'NOTHING_TO_BUILD' }))).toBe('course_build.heading.nothing');
    expect(buildHeadingKey(build({ status: 'COMPLETED' }))).toBe('course_build.heading.done');
  });

  it('explains each reason a build found nothing to build from', () => {
    expect(gateReasonKey('no-sources')).toBe('course_build.gate.no_sources');
    expect(gateReasonKey('all-sources-blocked')).toBe('course_build.gate.blocked');
    expect(gateReasonKey('login-only')).toBe('course_build.gate.login');
    expect(gateReasonKey('too-few-pages')).toBe('course_build.gate.too_few_pages');
    expect(gateReasonKey('too-few-words')).toBe('course_build.gate.too_few_words');
    expect(gateReasonKey(null)).toBe('course_build.nothing_body');
  });

  it('keeps the card up after a build ends with nothing, so the reason stays readable', () => {
    const ended = (status: CourseBuildSummary['status'], hoursAgo: number) =>
      build({
        status,
        finishedAt: new Date(Date.parse('2026-11-24T12:00:00.000Z') - hoursAgo * 3_600_000).toISOString()
      });
    const now = Date.parse('2026-11-24T12:00:00.000Z');

    expect(showsCourseBuildCard(build({ status: 'RUNNING' }), now)).toBe(true);
    expect(showsCourseBuildCard(ended('NOTHING_TO_BUILD', 1), now)).toBe(true);
    expect(showsCourseBuildCard(ended('FAILED', 1), now)).toBe(true);
    expect(showsCourseBuildCard(ended('NOTHING_TO_BUILD', 25), now)).toBe(false);
    expect(showsCourseBuildCard(ended('COMPLETED', 1), now)).toBe(false);
    expect(showsCourseBuildCard(ended('CANCELED', 1), now)).toBe(false);
    expect(showsCourseBuildCard(null, now)).toBe(false);
  });

  it('gives the card a body that matches the state it is in', () => {
    expect(courseBuildCardBodyKey(build({ status: 'RUNNING' }))).toBe('course_build.card_body');
    expect(courseBuildCardBodyKey(build({ status: 'NOTHING_TO_BUILD', gateReason: 'login-only' }))).toBe(
      'course_build.gate.login'
    );
    expect(courseBuildCardBodyKey(build({ status: 'FAILED' }))).toBe('course_build.failed_body');
  });

  it('treats only pending and running builds as active', () => {
    expect(isCourseBuildActive(build({ status: 'PENDING' }))).toBe(true);
    expect(isCourseBuildActive(build({ status: 'COMPLETED' }))).toBe(false);
    expect(isCourseBuildActive(null)).toBe(false);
  });

  it('labels a source by host and path and lists ready courses', () => {
    expect(sourceLabel({ url: 'https://help.acme.com/' })).toBe('help.acme.com');
    expect(sourceLabel({ url: 'https://acme.com/docs/' })).toBe('acme.com/docs');
    expect([
      ...readyCourseIds(build({ courses: [course({ id: 'a', status: 'READY' }), course({ id: 'b' })] }))
    ]).toEqual(['a']);
  });

  it('shows the planning step once every source has settled and until the first course is listed', () => {
    const source = (status: string, pagesRead: number): CourseBuildSource => ({
      kind: 'help-center',
      url: `https://${status.toLowerCase()}.acme.com/`,
      status,
      pagesRead,
      outcome: null
    });
    const read = source('READ', 230);
    const failed = source('FAILED', 0);
    const reading = source('READING', 12);

    expect(planningStep(build({ sources: [read, reading] }))).toBeNull();
    expect(planningStep(build({ sources: [read, failed] }))).toEqual({
      key: 'course_build.planning_step.understand',
      pages: 230
    });
    expect(buildHeadingKey(build({ sources: [read, failed] }))).toBe('course_build.heading.planning');
    expect(planningStep(build({ stage: 'plan', sources: [read] }))).toEqual({
      key: 'course_build.planning_step.plan'
    });
    expect(planningStep(build({ stage: 'plan', sources: [read], courses: [course({})] }))).toBeNull();
    expect(planningStep(build({ status: 'FAILED', sources: [read] }))).toBeNull();
  });

  it('names what each course was built from', () => {
    expect(courseBasisKey('documentation')).toBe('course_build.basis.documentation');
    expect(courseBasisKey('product')).toBe('course_build.basis.product');
    expect(courseBasisKey('topic')).toBe('course_build.basis.topic');
    expect(courseBasisKey('outline')).toBe('course_build.basis.outline');
  });

  it('explains a draft outline by why the site could not be read, and keeps its card for a day', () => {
    const now = Date.parse('2026-11-24T12:00:00.000Z');
    const outline = build({
      status: 'COMPLETED',
      gateReason: 'refuses-ai-input',
      courses: [course({ basis: 'outline', status: 'READY' })],
      finishedAt: '2026-11-24T11:00:00.000Z'
    });

    expect(isOutlineBuild(outline)).toBe(true);
    expect(isOutlineBuild(build({ status: 'COMPLETED', courses: [course({ basis: 'product' })] }))).toBe(false);
    expect(showsCourseBuildCard(outline, now)).toBe(true);
    expect(courseBuildCardBodyKey(outline)).toBe('course_build.outline.refuses_ai_input');
    expect(buildHeadingKey(outline)).toBe('course_build.heading.outline');
    expect(outlineReasonKey('login-only')).toBe('course_build.outline.login');
    expect(outlineReasonKey('too-few-pages')).toBe('course_build.outline.empty');
    expect(gateReasonKey('refuses-ai-input')).toBe('course_build.gate.refuses_ai_input');
  });
});

describe('canRetryCourseBuild', () => {
  it('offers a new build after a failure or an empty build', () => {
    expect(canRetryCourseBuild(build({ status: 'FAILED' }))).toBe(true);
    expect(canRetryCourseBuild(build({ status: 'NOTHING_TO_BUILD', gateReason: 'too-few-pages' }))).toBe(true);
  });

  it('never offers one while the build runs, after it completes, or when it was canceled', () => {
    expect(canRetryCourseBuild(build({ status: 'RUNNING' }))).toBe(false);
    expect(canRetryCourseBuild(build({ status: 'COMPLETED' }))).toBe(false);
    expect(canRetryCourseBuild(build({ status: 'CANCELED' }))).toBe(false);
    expect(canRetryCourseBuild(null)).toBe(false);
  });

  it('keeps courses that are already created instead of offering a new build', () => {
    expect(canRetryCourseBuild(build({ status: 'FAILED', courses: [course({ status: 'READY' })] }))).toBe(false);
  });

  it.each(['login-only', 'all-sources-blocked', 'refuses-ai-input'])(
    'does not offer a new build when the site stopped it for good (%s)',
    (gateReason) => {
      expect(canRetryCourseBuild(build({ status: 'NOTHING_TO_BUILD', gateReason }))).toBe(false);
    }
  );
});

describe('createdCourseIds', () => {
  it('names the workspace courses a build created, ignoring one still being written', () => {
    const running = build({
      courses: [
        course({ status: 'READY', courseId: 'course-1' }),
        course({ id: 'c2', status: 'WRITING', courseId: 'course-2' }),
        course({ id: 'c3', status: 'READY' })
      ]
    });

    expect(createdCourseIds(running)).toEqual(['course-1']);
  });
});

describe('hasUnlistedReadyCourse', () => {
  const now = Date.parse('2026-11-20T01:00:00.000Z');
  const readyCourse = course({ status: 'READY', courseId: 'course-1' });

  it('finds a ready course the list was loaded without', () => {
    const finished = build({ status: 'COMPLETED', finishedAt: '2026-11-20T00:58:00.000Z', courses: [readyCourse] });

    expect(hasUnlistedReadyCourse(finished, new Set(), now)).toBe(true);
    expect(hasUnlistedReadyCourse(build({ courses: [readyCourse] }), new Set(), now)).toBe(true);
  });

  it('ignores courses already listed or not ready yet', () => {
    const running = build({ courses: [readyCourse, course({ id: 'c2', status: 'WRITING', courseId: 'course-2' })] });

    expect(hasUnlistedReadyCourse(running, new Set(['course-1']), now)).toBe(false);
  });

  it('ignores a build that ended long ago, so a deleted course never reloads the list', () => {
    const old = build({ status: 'COMPLETED', finishedAt: '2026-11-19T00:00:00.000Z', courses: [readyCourse] });

    expect(hasUnlistedReadyCourse(old, new Set(), now)).toBe(false);
  });
});
