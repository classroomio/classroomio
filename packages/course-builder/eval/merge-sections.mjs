/**
 * The report of a saved written course after some of its sections were written again: the gaps of the replaced
 * sections' lessons give way to the rewrite's gaps, image and video counts are recounted from the merged course, and the
 * counters a whole-course run cannot split by section (uncited paragraphs, skipped media, dropped questions) become
 * null, so a rewrite never adds to totals it cannot attribute.
 */
export function mergedReport(saved, rewritten, mergedCourse, replacedSectionKeys) {
  const replacedTopics = new Set(
    [...saved.course.sections, ...rewritten.course.sections]
      .filter((section) => replacedSectionKeys.has(section.key))
      .flatMap((section) => section.lessons.map((lesson) => lesson.title))
  );
  const blocks = mergedCourse.sections.flatMap((section) => section.lessons.flatMap((lesson) => lesson.blocks));
  const countOf = (type) => blocks.filter((block) => block.type === type).length;

  return {
    gaps: [...saved.gaps.filter((gap) => !replacedTopics.has(gap.topic)), ...rewritten.gaps],
    stats: {
      uncitedParagraphs: null,
      skippedMedia: null,
      images: countOf('image'),
      videos: countOf('video'),
      droppedQuestions: null
    }
  };
}
