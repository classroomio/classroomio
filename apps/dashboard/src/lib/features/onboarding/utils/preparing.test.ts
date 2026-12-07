import { describe, expect, it } from 'vitest';

import type { CourseBuildSummary } from '$features/course-build/utils/types';
import {
  buildEnding,
  courseBlockState,
  rowStatus,
  sampleProgress,
  starterBlocks,
  starterProgress,
  websiteBlocks,
  websiteProgress
} from './preparing';

const labels = {
  workspace: 'Acme',
  waiting: 'Planning',
  courseKind: 'Kurs',
  workspaceKind: 'Arbeitsbereich',
  states: { planned: 'Geplant', writing: 'Schreibt', ready: 'Fertig', failed: 'Fehler' }
};

function build(overrides: Partial<CourseBuildSummary>): CourseBuildSummary {
  return {
    id: 'b1',
    status: 'RUNNING',
    stage: 'read',
    createdAt: '2026-11-26T10:00:00.000Z',
    finishedAt: null,
    gateReason: null,
    sources: [],
    courses: [],
    ...overrides
  } as CourseBuildSummary;
}

function course(id: string, status: string): CourseBuildSummary['courses'][number] {
  return {
    id,
    title: `Course ${id}`,
    status,
    sectionsWritten: 0,
    sectionsTotal: 6,
    courseId: null,
    basis: 'product'
  } as never;
}

describe('websiteProgress', () => {
  it('follows the build from reading to planning to the first course', () => {
    expect(websiteProgress(build({ stage: 'discover' }))).toEqual({ current: 0, finished: false });
    expect(websiteProgress(build({ stage: 'read' }))).toEqual({ current: 0, finished: false });
    expect(websiteProgress(build({ stage: 'understand' }))).toEqual({ current: 1, finished: false });
    expect(websiteProgress(build({ stage: 'plan' }))).toEqual({ current: 1, finished: false });
    expect(websiteProgress(build({ stage: 'write', courses: [course('a', 'PLANNED')] }))).toEqual({
      current: 2,
      finished: false
    });
    expect(websiteProgress(build({ stage: 'write', courses: [course('a', 'WRITING')] }))).toEqual({
      current: 3,
      finished: false
    });
  });

  it('is finished when a course is ready or the build has ended', () => {
    expect(websiteProgress(build({ stage: 'write', courses: [course('a', 'READY')] })).finished).toBe(true);
    expect(websiteProgress(build({ status: 'NOTHING_TO_BUILD', stage: 'done' })).finished).toBe(true);
    expect(websiteProgress(build({ status: 'FAILED', stage: 'done' })).finished).toBe(true);
  });
});

describe('sample and starter progress', () => {
  it('runs a sample starter as a short sequence, one row per 400 ms', () => {
    expect(sampleProgress(0, true)).toEqual({ current: 0, finished: false });
    expect(sampleProgress(850, true)).toEqual({ current: 2, finished: false });
    expect(sampleProgress(1600, true)).toEqual({ current: 4, finished: true });
    expect(sampleProgress(1600, false).finished).toBe(false);
  });

  it('follows the stage of an AI starter', () => {
    expect(starterProgress('queued', false).current).toBe(0);
    expect(starterProgress('drafting', false).current).toBe(1);
    expect(starterProgress('finishing', false).current).toBe(3);
    expect(starterProgress('done', true).finished).toBe(true);
  });

  it('marks rows done, now and waiting', () => {
    const progress = { current: 1, finished: false };

    expect(rowStatus(progress, 'understanding')).toBe('done');
    expect(rowStatus(progress, 'drafting')).toBe('now');
    expect(rowStatus(progress, 'organising')).toBe('waiting');
    expect(rowStatus({ current: 4, finished: true }, 'finishing')).toBe('done');
  });
});

describe('blocks', () => {
  it('shows a quiet placeholder per course until the courses are planned', () => {
    const blocks = websiteBlocks(build({}), websiteProgress(build({})), labels);

    expect(blocks.map((block) => block.id)).toEqual([
      'placeholder-0',
      'placeholder-1',
      'placeholder-2',
      'placeholder-3'
    ]);
    expect(blocks.every((block) => block.kind === 'COURSE' && block.tone === 'empty' && block.placeholder)).toBe(true);
  });

  it('gives the real courses the placeholders widths, so the stack keeps its shape', () => {
    const placeholders = websiteBlocks(build({}), websiteProgress(build({})), labels);
    const planned = build({
      stage: 'write',
      courses: [course('a', 'PLANNED'), course('b', 'PLANNED'), course('c', 'PLANNED'), course('d', 'PLANNED')]
    });
    const blocks = websiteBlocks(planned, websiteProgress(planned), labels);

    expect(placeholders.map((block) => block.width)).toEqual([340, 300, 340, 300]);
    expect(blocks.map((block) => block.width)).toEqual(placeholders.map((block) => block.width));
    expect(blocks.some((block) => block.placeholder)).toBe(false);
  });

  it('stacks a block per course by state, then the workspace once the first course is being written', () => {
    const planned = build({ stage: 'write', courses: [course('a', 'PLANNED'), course('b', 'PLANNED')] });
    expect(websiteBlocks(planned, websiteProgress(planned), labels).map((block) => block.kind)).toEqual([
      'COURSE',
      'COURSE'
    ]);

    const writing = build({ stage: 'write', courses: [course('a', 'READY'), course('b', 'WRITING')] });
    const blocks = websiteBlocks(writing, websiteProgress(writing), labels);

    expect(blocks.map((block) => block.kind)).toEqual(['COURSE', 'COURSE', 'WORKSPACE']);
    expect(blocks[0].tone).toBe('blue');
    expect(blocks[1].tone).toBe('soft');
    expect(blocks[2]).toMatchObject({ label: 'Acme', tone: 'ink' });
  });

  it('labels each block with the translated kind and each course with its state', () => {
    const writing = build({
      stage: 'write',
      courses: [course('a', 'READY'), course('b', 'CHECKING'), course('c', 'PLANNED')]
    });
    const blocks = websiteBlocks(writing, websiteProgress(writing), labels);

    expect(blocks.map((block) => block.status)).toEqual(['Fertig', 'Schreibt', 'Geplant', undefined]);
    expect(blocks.map((block) => block.kindLabel)).toEqual(['Kurs', 'Kurs', 'Kurs', 'Arbeitsbereich']);
    expect(blocks.map((block) => block.id)).toEqual(['a', 'b', 'c', 'workspace']);
  });

  it('stacks starter drafts and adds the workspace at the end', () => {
    const placeholders = starterBlocks([], { current: 0, finished: false }, labels);

    expect(placeholders).toHaveLength(4);
    expect(placeholders[0]).toMatchObject({ kind: 'COURSE', tone: 'empty', placeholder: true });
    expect(starterBlocks(['One', 'Two'], { current: 4, finished: true }, labels).map((block) => block.kind)).toEqual([
      'COURSE',
      'COURSE',
      'WORKSPACE'
    ]);
  });
});

describe('courseBlockState', () => {
  it('maps build course statuses to the three visible states', () => {
    expect(courseBlockState('PLANNED')).toBe('planned');
    expect(courseBlockState('WRITING')).toBe('writing');
    expect(courseBlockState('EXPORTING')).toBe('writing');
    expect(courseBlockState('READY')).toBe('ready');
    expect(courseBlockState('FAILED')).toBe('failed');
  });
});

describe('buildEnding', () => {
  it('is null while the build runs', () => {
    expect(buildEnding(build({ status: 'RUNNING' }))).toBeNull();
    expect(buildEnding(null)).toBeNull();
  });

  it('names each way a build can stop without courses', () => {
    expect(buildEnding(build({ status: 'NOTHING_TO_BUILD', stage: 'done' }))).toBe('nothing');
    expect(buildEnding(build({ status: 'FAILED', stage: 'done' }))).toBe('failed');
    expect(buildEnding(build({ status: 'CANCELED', stage: 'done' }))).toBe('canceled');
  });

  it('keeps the checklist for a stopped build that already created courses', () => {
    expect(buildEnding(build({ status: 'FAILED', courses: [course('a', 'READY'), course('b', 'FAILED')] }))).toBeNull();
    expect(buildEnding(build({ status: 'COMPLETED', courses: [course('a', 'READY')] }))).toBeNull();
  });

  it('reports a draft outline', () => {
    const outline = { ...course('a', 'READY'), basis: 'outline' } as CourseBuildSummary['courses'][number];

    expect(buildEnding(build({ status: 'COMPLETED', courses: [outline] }))).toBe('outline');
  });
});
