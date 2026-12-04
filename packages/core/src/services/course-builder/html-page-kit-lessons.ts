import { checkVisual } from '@cio/course-builder';
import { VISUAL_LESSONS } from '@cio/course-builder/visual-lessons';

import { visualPageContent } from './html-page-kit';
import { DEFAULT_PAGE_LABELS, PAGE_CONTRACT_VERSION, type TPageData } from './html-pages';

/**
 * The page of each test-set lesson whose visual passes `checkVisual` against the lesson, built as the course builder
 * builds it, with the English labels: what the harness's tests, the stories and the screenshots show. Tests and scripts only: the
 * test set's lesson texts are never loaded by a running build.
 */
export function kitLessonPages(): Array<{ lesson: string; data: TPageData }> {
  return VISUAL_LESSONS.flatMap((entry) => {
    if (!entry.visual || entry.excluded || checkVisual(entry.visual, entry).length) return [];
    const content = visualPageContent(entry.visual, entry);

    return [
      {
        lesson: entry.id,
        data: {
          version: PAGE_CONTRACT_VERSION,
          lang: entry.locale,
          dir: 'ltr',
          title: entry.title,
          labels: DEFAULT_PAGE_LABELS[content.kind],
          ...content
        } as TPageData
      }
    ];
  });
}
