import { t } from '$lib/utils/functions/translations';
import type { EnableSiteBuilderBody } from './types';

/**
 * The text a migration writes as the author's own, in the admin's language: what the legacy landing page took from
 * translations (the courses heading and the view-more label) and the copy of the platform pages.
 */
export function buildSiteConversionCopy(): NonNullable<EnableSiteBuilderBody['copy']> {
  return {
    catalogHeading: t.get('public_courses.heading'),
    browseCourses: t.get('dashboard.view_more'),
    catalogTitle: t.get('public_courses.heading'),
    catalogPageTitle: t.get('public_courses.heading'),
    courseTemplatePageTitle: t.get('site.migration.course_page_title'),
    notFoundPageTitle: t.get('site.migration.not_found_page_title'),
    notFoundTitle: t.get('site.migration.not_found_title'),
    notFoundText: t.get('site.migration.not_found_text'),
    notFoundButton: t.get('site.migration.not_found_button')
  };
}
