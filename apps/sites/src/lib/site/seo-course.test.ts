import { describe, expect, it } from 'vitest';
import type { TPublicSitePagePayload } from '@cio/utils/validation/site';

import { publicCourseFixture } from './course-fixture';
import { buildJsonLd, buildPageMeta } from './seo';

const payload = {
  siteId: 's',
  organizationId: 'o',
  publishedAt: null,
  theme: { preset: 'minimal', overrides: {} },
  chrome: { profile: { name: 'Acme Academy', sameAs: [] } },
  nav: [],
  redirect: null,
  isNotFound: false,
  page: {
    id: 'p',
    kind: 'COURSE_TEMPLATE',
    slug: 'course',
    title: 'Course',
    seo: { title: 'Template title' },
    access: 'public',
    document: { version: 1, sections: [] }
  },
  data: {}
} as unknown as TPublicSitePagePayload & { page: NonNullable<TPublicSitePagePayload['page']> };

const base = { payload, orgName: 'Acme', origin: 'https://acme.example.com', pathname: '/course/intro-to-data' };

describe('course page SEO', () => {
  it('uses the course for title, description, canonical and share image', () => {
    const meta = buildPageMeta({ ...base, course: publicCourseFixture() });

    expect(meta).toMatchObject({
      title: 'Intro to Data',
      description: 'Learn the basics of data analysis.',
      canonical: 'https://acme.example.com/course/intro-to-data',
      noindex: false,
      ogImage: 'https://cdn.example.com/banner.jpg',
      ogImageAlt: 'Intro to Data',
      ogImageSize: { width: 1200, height: 630 }
    });
  });

  it('emits the dashboard Course JSON-LD fields inside the site graph', () => {
    const graph = buildJsonLd({ ...base, course: publicCourseFixture() })!['@graph'] as Array<Record<string, unknown>>;
    const course = graph.find((node) => node['@type'] === 'Course');

    expect(course).toEqual({
      '@type': 'Course',
      name: 'Intro to Data',
      description: 'Learn the basics of data analysis.',
      provider: { '@type': 'Organization', name: 'Acme' },
      url: 'https://acme.example.com/course/intro-to-data',
      image: 'https://cdn.example.com/banner.jpg'
    });
  });

  it('leaves out the image when the course has no banner and breadcrumbs through the catalogue', () => {
    const graph = buildJsonLd({ ...base, course: publicCourseFixture({ bannerImage: null }) })!['@graph'] as Array<
      Record<string, unknown>
    >;
    const course = graph.find((node) => node['@type'] === 'Course');
    const breadcrumb = graph.find((node) => node['@type'] === 'BreadcrumbList') as {
      itemListElement: Array<{ item: string }>;
    };

    expect(course).not.toHaveProperty('image');
    expect(breadcrumb.itemListElement.map((entry) => entry.item)).toEqual([
      'https://acme.example.com/',
      'https://acme.example.com/courses',
      'https://acme.example.com/course/intro-to-data'
    ]);
  });
});
