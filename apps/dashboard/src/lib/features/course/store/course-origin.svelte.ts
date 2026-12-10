import { browser } from '$app/environment';
import { getNextCourseOrigin } from '../utils/course-origin';
import type { CourseOrigin } from '../utils/types';

const STORAGE_KEY = 'course-origin';

function readStoredOrigin(): CourseOrigin | null {
  if (!browser) return null;

  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);

    return raw ? (JSON.parse(raw) as CourseOrigin) : null;
  } catch {
    return null;
  }
}

function writeStoredOrigin(origin: CourseOrigin | null) {
  if (!browser) return;

  try {
    if (origin) {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(origin));
    } else {
      sessionStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // sessionStorage throws in private browsing and when the quota is full.
  }
}

function isDocumentReloadOrHistoryLoad() {
  const [navigationEntry] = performance.getEntriesByType('navigation') as PerformanceNavigationTiming[];

  return navigationEntry?.type === 'reload' || navigationEntry?.type === 'back_forward';
}

function restoreStoredOrigin() {
  if (isDocumentReloadOrHistoryLoad()) return readStoredOrigin();

  writeStoredOrigin(null);

  return null;
}

class CourseOriginStore {
  origin = $state<CourseOrigin | null>(null);
  private hasRestored = false;

  /**
   * Updates the remembered origin after a navigation into or within `courseId`. `from` is null on a full page load:
   * a reload or a back/forward load restores the origin this tab remembered, any other load starts without one.
   */
  record(courseId: string, from: URL | null) {
    if (!this.hasRestored) {
      this.hasRestored = true;
      this.origin = restoreStoredOrigin();
    }

    const nextOrigin = getNextCourseOrigin(courseId, from, this.origin);
    if (nextOrigin === this.origin) return;

    this.origin = nextOrigin;
    writeStoredOrigin(nextOrigin);
  }

  /** Forgets the origin once the user leaves the course, so a later full load of it does not restore a stale link. */
  clear() {
    this.origin = null;
    writeStoredOrigin(null);
  }

  getFor(courseId: string) {
    return this.origin?.courseId === courseId ? this.origin : null;
  }
}

export const courseOriginStore = new CourseOriginStore();
