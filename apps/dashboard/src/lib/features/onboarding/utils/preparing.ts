import type { BlockStackBlock, BlockStackTone } from '@cio/ui/custom/block-stack';
import { STARTER_JOB_STAGES, type TStarterJobStage } from '@cio/utils/constants/onboarding';
import { COURSE_BUILD_COURSE_COUNT } from '@cio/utils/constants/course-build';
import { isOutlineBuild, readyCourseIds } from '$features/course-build/utils/course-build-utils';
import type { CourseBuildSummary } from '$features/course-build/utils/types';

export const PREPARING_ROWS = ['understanding', 'drafting', 'organising', 'finishing'] as const;
export type PreparingRow = (typeof PREPARING_ROWS)[number];

/** How long the sample sequence stays on each row. */
export const SAMPLE_ROW_MS = 400;

export interface PreparingProgress {
  /** Index of the row being worked on; ignored once `finished`. */
  current: number;
  finished: boolean;
}

const READING_STAGES = new Set(['queued', 'discover', 'read']);
const PLANNING_STAGES = new Set(['understand', 'plan']);

/** Whether a website build has ended: with courses, an outline, or without anything. */
export function isBuildEnded(build: Pick<CourseBuildSummary, 'status'>): boolean {
  return build.status !== 'PENDING' && build.status !== 'RUNNING';
}

/**
 * Where a website build stands on the four rows: reading the site, understanding it and planning, the course list
 * waiting for its first writer, and the first course being written. Finished once the build ends or a course is ready.
 */
export function websiteProgress(build: CourseBuildSummary): PreparingProgress {
  if (isBuildEnded(build) || build.courses.some((course) => course.status === 'READY')) {
    return { current: PREPARING_ROWS.length, finished: true };
  }
  if (READING_STAGES.has(build.stage)) return { current: 0, finished: false };
  if (PLANNING_STAGES.has(build.stage) || !build.courses.length) return { current: 1, finished: false };

  const writing = build.courses.some((course) => course.status !== 'PLANNED');

  return { current: writing ? 3 : 2, finished: false };
}

/** A sample starter has its drafts already, so its rows run as a short sequence, one row per `SAMPLE_ROW_MS`. */
export function sampleProgress(elapsedMs: number, starterDone: boolean): PreparingProgress {
  const index = Math.floor(Math.max(0, elapsedMs) / SAMPLE_ROW_MS);

  return index >= PREPARING_ROWS.length && starterDone
    ? { current: PREPARING_ROWS.length, finished: true }
    : { current: Math.min(index, PREPARING_ROWS.length - 1), finished: false };
}

/** The rows of an AI starter job follow its own stage. */
export function starterProgress(stage: TStarterJobStage, starterDone: boolean): PreparingProgress {
  if (starterDone) return { current: PREPARING_ROWS.length, finished: true };

  const index = STARTER_JOB_STAGES.indexOf(stage);

  return { current: Math.max(0, Math.min(index - 1, PREPARING_ROWS.length - 1)), finished: false };
}

export function rowStatus(progress: PreparingProgress, row: PreparingRow): 'done' | 'now' | 'waiting' {
  const index = PREPARING_ROWS.indexOf(row);
  if (progress.finished || index < progress.current) return 'done';

  return index === progress.current ? 'now' : 'waiting';
}

const COURSE_TONES: BlockStackTone[] = ['sand', 'tint'];

function courseTone(status: string, index: number): BlockStackTone {
  if (status === 'READY') return 'blue';
  if (status === 'FAILED') return 'muted';
  if (status === 'PLANNED') return COURSE_TONES[index % COURSE_TONES.length];

  return 'soft';
}

export type CourseBlockState = 'planned' | 'writing' | 'ready' | 'failed';

export function courseBlockState(status: string): CourseBlockState {
  if (status === 'READY') return 'ready';
  if (status === 'FAILED') return 'failed';
  if (status === 'PLANNED') return 'planned';

  return 'writing';
}

export interface PreparingBlockLabels {
  workspace: string;
  waiting: string;
  courseKind: string;
  workspaceKind: string;
  states: Record<CourseBlockState, string>;
}

const COURSE_BLOCK_WIDTH = 340;
const COURSE_BLOCK_NARROWING = 40;

function courseBlockWidth(index: number): number {
  return COURSE_BLOCK_WIDTH - (index % 2) * COURSE_BLOCK_NARROWING;
}

/** Quiet blocks where the courses will land, so the stack shows what is coming instead of one lone waiting block. */
function placeholderBlocks(labels: PreparingBlockLabels): BlockStackBlock[] {
  return Array.from({ length: COURSE_BUILD_COURSE_COUNT }, (_, index) => ({
    id: `placeholder-${index}`,
    kind: 'COURSE',
    kindLabel: labels.courseKind,
    label: labels.waiting,
    tone: 'empty',
    placeholder: true,
    width: courseBlockWidth(index)
  }));
}

function workspaceBlock(labels: PreparingBlockLabels): BlockStackBlock {
  return {
    id: 'workspace',
    kind: 'WORKSPACE',
    kindLabel: labels.workspaceKind,
    label: labels.workspace,
    tone: 'ink',
    width: 280
  };
}

/** A course block per planned course, showing its state, then the workspace once the first course is being written. */
export function websiteBlocks(
  build: CourseBuildSummary,
  progress: PreparingProgress,
  labels: PreparingBlockLabels
): BlockStackBlock[] {
  if (!build.courses.length) return placeholderBlocks(labels);

  const blocks: BlockStackBlock[] = build.courses.map((course, index) => ({
    id: course.id,
    kind: 'COURSE',
    kindLabel: labels.courseKind,
    label: course.title,
    status: labels.states[courseBlockState(course.status)],
    tone: courseTone(course.status, index),
    width: courseBlockWidth(index)
  }));
  if (progress.current >= 3 || progress.finished) blocks.push(workspaceBlock(labels));

  return blocks;
}

/** The drafts of a sample or AI starter, then the workspace once the rows reach the last one. */
export function starterBlocks(
  titles: string[],
  progress: PreparingProgress,
  labels: PreparingBlockLabels
): BlockStackBlock[] {
  if (!titles.length) return placeholderBlocks(labels);

  const blocks: BlockStackBlock[] = titles.map((title, index) => ({
    id: `draft-${index}`,
    kind: 'COURSE',
    kindLabel: labels.courseKind,
    label: title,
    tone: COURSE_TONES[index % COURSE_TONES.length],
    width: courseBlockWidth(index)
  }));
  if (progress.current >= 3 || progress.finished) blocks.push(workspaceBlock(labels));

  return blocks;
}

export type BuildEnding = 'outline' | 'nothing' | 'failed' | 'canceled';

/**
 * How a website build ended, when the preparing screen should say so instead of its checklist: a draft outline, or a
 * build that stopped before creating any course. A build that created courses ends on the checklist, whatever its
 * status, so the person keeps what was made. Null while it runs.
 */
export function buildEnding(build: CourseBuildSummary | null | undefined): BuildEnding | null {
  if (!build || !isBuildEnded(build)) return null;
  if (isOutlineBuild(build)) return 'outline';
  if (readyCourseIds(build).size > 0) return null;

  switch (build.status) {
    case 'NOTHING_TO_BUILD':
      return 'nothing';
    case 'FAILED':
      return 'failed';
    case 'CANCELED':
      return 'canceled';
    default:
      return null;
  }
}
