import type { TSitePageKind } from '../constants/site';
import type { TSitePageDocument } from '../validation/site';
import { createSiteDocumentBuilder } from './builders';

export type TSiteSystemCopy = {
  catalogTitle: string;
  catalogPageTitle: string;
  courseTemplatePageTitle: string;
  notFoundPageTitle: string;
  notFoundTitle: string;
  notFoundText: string;
  notFoundButton: string;
};

export const DEFAULT_SITE_SYSTEM_COPY: TSiteSystemCopy = {
  catalogTitle: 'Courses',
  catalogPageTitle: 'Courses',
  courseTemplatePageTitle: 'Course',
  notFoundPageTitle: 'Not found',
  notFoundTitle: 'Page not found',
  notFoundText: 'The page you are looking for does not exist or has moved.',
  notFoundButton: 'Back to home'
};

export type TSiteSystemPage = {
  kind: Extract<TSitePageKind, 'CATALOG' | 'COURSE_TEMPLATE' | 'NOT_FOUND'>;
  slug: string;
  title: string;
  position: number;
  document: TSitePageDocument;
};

function buildCatalogDocument(copy: TSiteSystemCopy): TSitePageDocument {
  const { block, section, document } = createSiteDocumentBuilder('catalog');

  return document([
    section([[block('heading', { title: copy.catalogTitle, level: 1, size: '2xl' })]], { paddingY: 'md' }),
    section([[block('course-catalog', {})]], { paddingY: 'sm' })
  ]);
}

function buildCourseTemplateDocument(): TSitePageDocument {
  const { block, section, document } = createSiteDocumentBuilder('course');

  return document([
    section([[block('course-hero', { showBreadcrumb: true, showFacts: true })]], { paddingY: 'md' }),
    section(
      [
        [
          block('course-info', { section: 'description' }),
          block('course-chips', { field: 'skills' }),
          block('course-curriculum', { expandFirst: true }),
          block('course-instructor', {}),
          block('course-reviews-section', { limit: 3 })
        ],
        [
          block('course-glance', {
            sticky: true,
            facts: ['type', 'level', 'duration', 'lessons', 'students', 'certificate']
          }),
          block('course-pricing', { showDiscount: true })
        ]
      ],
      { paddingY: 'md', layout: '2fr 1fr' }
    )
  ]);
}

function buildNotFoundDocument(copy: TSiteSystemCopy): TSitePageDocument {
  const { block, section, button, document } = createSiteDocumentBuilder('not-found');

  return document([
    section(
      [
        [
          block('heading', {
            title: copy.notFoundTitle,
            subtitle: copy.notFoundText,
            level: 1,
            size: '2xl',
            align: 'center'
          }),
          block('button-group', {
            items: [button(copy.notFoundButton, { kind: 'page', value: '' })],
            align: 'center'
          })
        ]
      ],
      { paddingY: 'xl' }
    )
  ]);
}

/**
 * The platform pages every site has: the course catalogue at /courses, the template behind /course/[slug] and the 404 page.
 */
export function buildSiteSystemPages(copy: TSiteSystemCopy = DEFAULT_SITE_SYSTEM_COPY): TSiteSystemPage[] {
  return [
    {
      kind: 'CATALOG',
      slug: 'courses',
      title: copy.catalogPageTitle,
      position: 1,
      document: buildCatalogDocument(copy)
    },
    {
      kind: 'COURSE_TEMPLATE',
      slug: 'course',
      title: copy.courseTemplatePageTitle,
      position: 2,
      document: buildCourseTemplateDocument()
    },
    {
      kind: 'NOT_FOUND',
      slug: '404',
      title: copy.notFoundPageTitle,
      position: 3,
      document: buildNotFoundDocument(copy)
    }
  ];
}
