import type { PackageCourse } from '../package/schema';

const MIN_SECTION_LESSONS = 2;

export interface SectionMerge {
  /** The section kept, then the one whose lessons and questions moved to its end. */
  sectionKeys: [string, string];
  reason: string;
}

export interface MergedSections {
  course: PackageCourse;
  merges: SectionMerge[];
}

/**
 * Merges every section with fewer than 2 lessons into the section before it, the first one into the next. The second
 * section's lessons and questions move to the end of the first. A course with one section is left as it is.
 */
export function mergeSmallSections(source: PackageCourse): MergedSections {
  const course: PackageCourse = structuredClone(source);
  const merges: SectionMerge[] = [];
  let index = 0;

  while (course.sections.length > 1 && index < course.sections.length) {
    if (course.sections[index].lessons.length >= MIN_SECTION_LESSONS) {
      index += 1;
      continue;
    }

    const [into, from] = index === 0 ? [0, 1] : [index - 1, index];
    const kept = course.sections[into];
    const moved = course.sections[from];
    kept.lessons.push(...moved.lessons);
    kept.check.push(...moved.check);
    const firstTrueFalse = kept.check.findIndex((question) => question.type === 'true-false');
    const extra = kept.check.filter(
      (question, position) => question.type === 'true-false' && position !== firstTrueFalse
    ).length;
    if (extra) {
      kept.check = kept.check.filter(
        (question, position) => question.type !== 'true-false' || position === firstTrueFalse
      );
    }
    course.sections.splice(from, 1);
    merges.push({
      sectionKeys: [kept.key, moved.key],
      reason: `A section needs at least ${MIN_SECTION_LESSONS} lessons.${extra ? ` ${extra} extra true/false question${extra === 1 ? ' was' : 's were'} left out.` : ''}`
    });
    index = into;
  }

  return { course, merges };
}
