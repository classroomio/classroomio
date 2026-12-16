import { getContext, setContext } from 'svelte';
import type { PublicCourseSidebarItem } from './types';

export interface PublicCourseFooterNavContext {
  readonly prev: PublicCourseSidebarItem | null;
  readonly next: PublicCourseSidebarItem | null;
  readonly hrefFor?: (item: PublicCourseSidebarItem) => string;
  readonly onNavigate?: (item: PublicCourseSidebarItem) => void;
  readonly prevLabel: string;
  readonly nextLabel: string;
}

const KEY = Symbol('publicCourseFooterNav');

export function setPublicCourseFooterNavContext(ctx: PublicCourseFooterNavContext): void {
  setContext(KEY, ctx);
}

export function getPublicCourseFooterNavContext(): PublicCourseFooterNavContext | null {
  return getContext<PublicCourseFooterNavContext | null>(KEY) ?? null;
}
