import type { PathDifficulty } from '../utils/types';
import type { LearnerRequirement } from '../utils/learner-path-display';

export type LearningPathView = 'grid' | 'list';
export type CourseStatus = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export interface CourseLibraryPathRef {
  id: string;
  name: string;
  href: string;
}

export interface CourseLibraryItem {
  id: string;
  title: string;
  description: string;
  coverGradient?: string;
  coverImage?: string;
  difficulty?: PathDifficulty;
  status: CourseStatus;
  progressPercent: number;
  progressRate?: number;
  partOfPath: CourseLibraryPathRef | null;
  href: string;
  lessonCount?: number;
  exerciseCount?: number;
  courseType?: string;
}

export type CourseInPathState = 'COMPLETED' | 'NOT_STARTED' | 'IN_PROGRESS' | 'LOCKED';

export interface CourseInPathNode {
  title: string;
  state: CourseInPathState;
  courseId: string;
  href: string;
}

export interface CourseInPathNextInfo {
  position: number;
  title: string;
  courseId: string;
  isUnlocked: boolean;
  href: string;
  remainingLessons: number;
  remainingExercises: number;
}

export interface CourseInPathContext {
  courseId: string;
  pathName: string;
  pathHref: string;
  nodes: CourseInPathNode[];
  currentPosition: number;
  next: CourseInPathNextInfo | null;
  isPathComplete: boolean;
  isPaused: boolean;
  current: CourseInPathCurrentInfo;
}

export interface CourseInPathCurrentInfo {
  requirement: LearnerRequirement | null;
  dueAt: string | null;
  isComplete: boolean;
}
