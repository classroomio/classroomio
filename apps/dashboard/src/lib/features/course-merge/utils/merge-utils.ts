import { COURSE_MERGE_MAX_COPIES } from '@cio/utils/validation/course/merge';
import type {
  CourseMergeActions,
  CourseMergeCopyChoice,
  CourseMergeItemRef,
  CourseMergePlan,
  CourseMergePlanCell,
  CourseMergePlanItem,
  CourseMergeStartInput,
  CourseMergeSuggestion
} from './types';

export const MERGE_WIZARD_STEPS = ['choose', 'review', 'cohorts', 'confirm'] as const;
export type MergeWizardStep = (typeof MERGE_WIZARD_STEPS)[number];

export const COURSE_MERGE_MAX_COURSES = COURSE_MERGE_MAX_COPIES + 1;

/** The courses one merge can take, keeping the primary when the list is too long. */
export function capMergeSelection(courseIds: string[], primaryId: string): string[] {
  if (courseIds.length <= COURSE_MERGE_MAX_COURSES) return [...courseIds];

  const primaryFirst = [...courseIds].sort(
    (first, second) => Number(second === primaryId) - Number(first === primaryId)
  );

  return primaryFirst.slice(0, COURSE_MERGE_MAX_COURSES);
}

/** Courses whose title contains the search text, ignoring case and surrounding spaces. */
export function filterMergeCandidates<TCourse extends { title: string | null }>(
  courses: TCourse[],
  search: string
): TCourse[] {
  const needle = search.trim().toLowerCase();
  if (!needle) return courses;

  return courses.filter((course) => (course.title ?? '').toLowerCase().includes(needle));
}

export function emptyMergeActions(): CourseMergeActions {
  return { addToPrimary: [], lockForCohort: [], rejectMatches: [] };
}

export function itemRefKey(ref: CourseMergeItemRef): string {
  return `${ref.copyCourseId}:${ref.itemType}:${ref.itemId}`;
}

export function hasItemRef(list: CourseMergeItemRef[], ref: CourseMergeItemRef): boolean {
  const key = itemRefKey(ref);

  return list.some((entry) => itemRefKey(entry) === key);
}

/** `list` with `ref` added when `included` is true, removed otherwise. */
export function withItemRef(
  list: CourseMergeItemRef[],
  ref: CourseMergeItemRef,
  included: boolean
): CourseMergeItemRef[] {
  const key = itemRefKey(ref);
  const rest = list.filter((entry) => itemRefKey(entry) !== key);

  return included ? [...rest, ref] : rest;
}

export type MergeSimilarMatch = { item: CourseMergePlanItem; copyCourseId: string; copyItemId: string };
export type MergeMissingItem = { item: CourseMergePlanItem; copyCourseId: string };

/** Matches made by a similar title only, which the admin should confirm. */
export function similarTitleMatches(plan: CourseMergePlan): MergeSimilarMatch[] {
  return plan.items.flatMap((item) =>
    Object.entries(item.cells)
      .filter(([, cell]) => cell.matchedBy === 'similar_title' && cell.copyItemId)
      .map(([copyCourseId, cell]) => ({ item, copyCourseId, copyItemId: cell.copyItemId! }))
  );
}

/** Primary items a copy never had. */
export function missingItems(plan: CourseMergePlan): MergeMissingItem[] {
  return plan.items.flatMap((item) =>
    Object.entries(item.cells)
      .filter(([, cell]) => cell.class === 'missing')
      .map(([copyCourseId]) => ({ item, copyCourseId }))
  );
}

export function differingItems(plan: CourseMergePlan): MergeMissingItem[] {
  return plan.items.flatMap((item) =>
    Object.entries(item.cells)
      .filter(([, cell]) => cell.class === 'differs')
      .map(([copyCourseId]) => ({ item, copyCourseId }))
  );
}

/** Plan items grouped by section title, in plan order. */
export function groupItemsBySection(
  items: CourseMergePlanItem[]
): { title: string | null; items: CourseMergePlanItem[] }[] {
  const groups: { title: string | null; items: CourseMergePlanItem[] }[] = [];
  for (const item of items) {
    const group = groups.find((candidate) => candidate.title === item.sectionTitle);
    if (group) {
      group.items.push(item);
    } else {
      groups.push({ title: item.sectionTitle, items: [item] });
    }
  }

  return groups;
}

export type MergeCellGroup = { itemClass: CourseMergePlanCell['class']; copyCourseIds: string[] };

/** One entry per result an item has across the copies, listing the copies that share it. */
export function groupCellsByClass(item: CourseMergePlanItem, copyCourseIds: string[]): MergeCellGroup[] {
  const groups: MergeCellGroup[] = [];
  for (const copyCourseId of copyCourseIds) {
    const itemClass = item.cells[copyCourseId]?.class;
    if (!itemClass) continue;

    const group = groups.find((candidate) => candidate.itemClass === itemClass);
    if (group) {
      group.copyCourseIds.push(copyCourseId);
    } else {
      groups.push({ itemClass, copyCourseIds: [copyCourseId] });
    }
  }

  return groups;
}

/** Default cohort choices: each copy without a cohort gets a new cohort named after it. */
export function defaultCopyChoices(plan: CourseMergePlan): Record<string, CourseMergeCopyChoice> {
  const choices: Record<string, CourseMergeCopyChoice> = {};
  for (const copy of plan.copies) {
    const course = plan.courses.find((candidate) => candidate.id === copy.courseId);
    choices[copy.courseId] = { cohortId: null, newCohortName: course?.title ?? '', syncRoster: true };
  }

  return choices;
}

export function buildMergeStartInput(
  plan: CourseMergePlan,
  actions: CourseMergeActions,
  choices: Record<string, CourseMergeCopyChoice>,
  title: string
): CourseMergeStartInput {
  const copies = plan.copies.map((copy) => {
    const choice = choices[copy.courseId];
    const syncRoster = choice?.syncRoster ?? true;
    if (!copy.needsCohort || !choice) return { courseId: copy.courseId, syncRoster };

    const cohort = choice.cohortId
      ? { cohortId: choice.cohortId }
      : { newCohortName: choice.newCohortName.trim() || copy.courseId };

    return { courseId: copy.courseId, cohort, syncRoster };
  });
  const primaryTitle = plan.courses.find((course) => course.id === plan.primaryCourseId)?.title ?? '';
  const trimmedTitle = title.trim();

  return {
    selection: { primaryCourseId: plan.primaryCourseId, copyCourseIds: plan.copies.map((copy) => copy.courseId) },
    actions,
    copies,
    title: trimmedTitle && trimmedTitle !== primaryTitle ? trimmedTitle : undefined
  };
}

/** Students who change course in the merge, across every copy. */
export function movingStudentCount(plan: CourseMergePlan): number {
  return plan.courses
    .filter((course) => course.id !== plan.primaryCourseId)
    .reduce((sum, course) => sum + course.studentCount, 0);
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

/** Whole days from now until `isoDate`, never below zero. */
export function daysUntil(isoDate: string | null, now: Date = new Date()): number {
  if (!isoDate) return 0;

  return Math.max(0, Math.ceil((new Date(isoDate).getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
}

/** Stable key for a suggested group of courses, independent of order. */
export function suggestionKey(suggestion: CourseMergeSuggestion): string {
  return [...suggestion.courseIds].sort().join(',');
}

/** Link to the merge wizard with the given courses selected. */
export function mergeWizardHref(orgPath: string, courseIds: string[] = [], primaryId = ''): string {
  const params = new URLSearchParams();
  if (courseIds.length > 0) params.set('courses', courseIds.join(','));
  if (primaryId) params.set('primary', primaryId);
  const search = params.toString();

  return `${orgPath}/courses/merge${search ? `?${search}` : ''}`;
}
