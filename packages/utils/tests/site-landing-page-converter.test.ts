import { describe, expect, it } from 'vitest';

import { buildSiteSystemPages, convertLandingPageToSite } from '../src/site-builder';
import { landingPageThemes } from '../src/validation/org-landing-page';
import { ZSiteChrome, ZSitePageDocument } from '../src/validation/site';

const source = (landingpage: unknown) => ({
  name: 'Certifi Academy',
  avatarUrl: 'https://cdn.example.com/logo.png',
  landingpage
});

const modernLandingPage = (theme: string) => ({
  theme,
  hero: {
    heading: 'Become a Certified AI Engineer',
    subheading: 'Master the skills and prove your expertise.',
    primaryAction: { label: 'Get Started', href: '/lms' },
    secondaryAction: { label: 'View Programs', href: '/courses' },
    image: 'https://images.example.com/hero.jpg',
    eyebrow: '// engineering academy',
    stats: [
      { label: 'Learners', value: '1,500+' },
      { label: 'Courses', value: '24' }
    ]
  },
  navItems: [
    { label: 'Courses', href: '/courses' },
    { label: 'About', href: '#about' },
    { label: 'Docs', href: 'https://docs.example.com' },
    { label: 'Broken', href: 'javascript:alert(1)' }
  ],
  footer: {
    brand: {
      tagline: 'Learn without limits',
      copyright: '© Certifi',
      socials: [
        { platform: 'x', href: 'https://x.com/certifi' },
        { platform: 'website', href: '/relative' }
      ]
    },
    columns: [
      {
        id: 'c1',
        heading: 'Product',
        links: [{ id: 'l1', label: 'Pricing', href: '/pricing' }],
        cta: { label: 'Contact us', href: 'mailto:hi@example.com' }
      }
    ],
    bottom: { text: 'All rights reserved', links: [{ id: 'b1', label: 'Privacy', href: '/privacy' }] }
  },
  embed: {
    enabled: true,
    title: 'Watch our intro',
    description: 'A two minute tour',
    code: '<iframe src="https://www.youtube.com/embed/abc" width="100%" height="480"></iframe>',
    secondaryAction: { label: 'Watch more', href: 'https://youtube.com/@certifi' }
  },
  callout: {
    enabled: true,
    heading: 'Ready when you are',
    description: 'Start your first course today.',
    action: { label: 'Enroll now', href: '/courses' }
  },
  links: {
    enabled: true,
    heading: 'Resources',
    description: 'Everything in one place',
    cards: [
      { icon: 'book-open', title: 'Guides', description: 'Read the guides', href: '/guides' },
      { icon: 'life-buoy', title: 'Support', description: 'Talk to us', href: 'https://support.example.com' },
      { icon: 'help-circle', title: 'FAQ', description: 'Common questions', href: '#faq' }
    ]
  }
});

function blockTypes(document: ReturnType<typeof ZSitePageDocument.parse>) {
  return document.sections.flatMap((section) =>
    section.columns.flatMap((column) => column.blocks.map((block) => block.type))
  );
}

describe.each(landingPageThemes)('landing page converter, %s theme', (theme) => {
  const converted = convertLandingPageToSite(source(modernLandingPage(theme)));

  it('keeps the theme as the site preset', () => {
    expect(converted.theme).toEqual({ preset: theme, overrides: {} });
  });

  it('keeps the section order of the legacy composers', () => {
    expect(converted.homeDocument.sections.map((section) => section.columns[0].blocks[0].type)).toEqual([
      'hero',
      'course-grid',
      'feature-grid',
      'heading',
      'cta-band'
    ]);
    expect(blockTypes(converted.homeDocument)).toEqual([
      'hero',
      'course-grid',
      'button-group',
      'feature-grid',
      'heading',
      'embed',
      'button-group',
      'cta-band'
    ]);
  });

  it('uses the theme components for the hero and the course grid', () => {
    const [hero, courses] = converted.homeDocument.sections.map((section) => section.columns[0].blocks[0]);

    expect(hero.variant).toBeUndefined();
    expect(courses.variant).toBeUndefined();
    expect(courses.props).toMatchObject({ query: { source: 'all', sort: 'featured', limit: 4 } });
  });

  it('maps the hero content', () => {
    const hero = converted.homeDocument.sections[0].columns[0].blocks[0];

    expect(hero.props).toMatchObject({
      eyebrow: '// engineering academy',
      title: 'Become a Certified AI Engineer',
      text: 'Master the skills and prove your expertise.',
      image: { url: 'https://images.example.com/hero.jpg', alt: 'Become a Certified AI Engineer' },
      stats: [
        { value: '1,500+', label: 'Learners' },
        { value: '24', label: 'Courses' }
      ]
    });
    expect((hero.props as { buttons: Array<{ label: string; link: unknown; variant: string }> }).buttons).toMatchObject(
      [
        { label: 'Get Started', link: { kind: 'page', value: 'lms' }, variant: 'primary' },
        { label: 'View Programs', link: { kind: 'page', value: 'courses' }, variant: 'secondary' }
      ]
    );
  });

  it('maps links, embed and callout content', () => {
    const [, , links, embed, callout] = converted.homeDocument.sections.map((section) => section.columns[0].blocks);

    expect(links[0].props).toMatchObject({
      title: 'Resources',
      subtitle: 'Everything in one place',
      columns: 3,
      items: [
        { icon: 'book-open', title: 'Guides', text: 'Read the guides', link: { kind: 'page', value: 'guides' } },
        { icon: 'life-buoy', title: 'Support', link: { kind: 'url', value: 'https://support.example.com' } },
        { icon: 'help-circle', title: 'FAQ', link: { kind: 'anchor', value: 'faq' } }
      ]
    });
    expect(embed[0].props).toMatchObject({ title: 'Watch our intro', subtitle: 'A two minute tour' });
    expect(embed[1].props).toMatchObject({ height: 480 });
    expect(callout[0].props).toMatchObject({
      title: 'Ready when you are',
      text: 'Start your first course today.',
      buttons: [{ label: 'Enroll now', link: { kind: 'page', value: 'courses' } }]
    });
  });

  it('maps navigation and footer into the chrome, dropping what cannot be linked', () => {
    const chrome = ZSiteChrome.parse(converted.chrome);

    expect(chrome.header.items.map((item) => item.label)).toEqual(['Courses', 'About', 'Docs']);
    expect(chrome.header.logo.text).toBe('Certifi Academy');
    expect(chrome.footer.brand).toMatchObject({
      tagline: 'Learn without limits',
      copyright: '© Certifi',
      socials: [{ platform: 'x', href: 'https://x.com/certifi' }]
    });
    expect(chrome.footer.columns[0]).toMatchObject({
      heading: 'Product',
      links: [{ label: 'Pricing', link: { kind: 'page', value: 'pricing' } }],
      cta: { label: 'Contact us', link: { kind: 'email', value: 'hi@example.com' } }
    });
    expect(chrome.footer.bottom).toMatchObject({ text: 'All rights reserved' });
  });

  it('is deterministic', () => {
    expect(convertLandingPageToSite(source(modernLandingPage(theme)))).toEqual(converted);
  });
});

describe('landing page converter edge cases', () => {
  it('skips disabled and empty optional sections', () => {
    const landing = modernLandingPage('minimal');
    const converted = convertLandingPageToSite(
      source({
        ...landing,
        links: { ...landing.links, enabled: false },
        embed: { ...landing.embed, enabled: false },
        callout: undefined
      })
    );

    expect(converted.homeDocument.sections.map((section) => section.columns[0].blocks[0].type)).toEqual([
      'hero',
      'course-grid'
    ]);
  });

  it('converts the legacy header shape', () => {
    const converted = convertLandingPageToSite(
      source({
        header: {
          title: 'Learn',
          titleHighlight: 'faster',
          subtitle: 'Courses for everyone',
          action: { label: 'Join', link: '/login' }
        },
        customLinks: { links: [{ label: 'Blog', url: 'https://blog.example.com' }] },
        footer: { twitter: 'https://x.com/legacy' },
        footerText: 'Legacy footer text'
      })
    );
    const hero = converted.homeDocument.sections[0].columns[0].blocks[0];

    expect(converted.theme.preset).toBe('quartz');
    expect(hero.props).toMatchObject({ title: 'Learn faster', text: 'Courses for everyone' });
    expect(converted.chrome.header.items.map((item) => item.label)).toEqual(['Blog']);
    expect(converted.chrome.footer.brand.socials).toEqual([{ platform: 'x', href: 'https://x.com/legacy' }]);
    expect(converted.chrome.footer.bottom?.text).toBe('Legacy footer text');
  });

  it('converts an empty landing page to the default home', () => {
    const converted = convertLandingPageToSite(source({}));

    expect(converted.homeDocument.sections.map((section) => section.columns[0].blocks[0].type)).toEqual([
      'hero',
      'course-grid'
    ]);
    expect(converted.chrome.header.items.map((item) => item.label)).toEqual(['Courses']);
  });

  it('uses the supplied copy for text the legacy page took from translations', () => {
    const converted = convertLandingPageToSite(source({}), { catalogHeading: 'Cours', browseCourses: 'Voir plus' });
    const column = converted.homeDocument.sections[1].columns[0];

    expect(column.blocks[0].props).toMatchObject({ title: 'Cours' });
    expect(column.blocks[1].props).toMatchObject({ items: [{ label: 'Voir plus' }] });
  });

  it('drops an embed too long for the embed block', () => {
    const landing = modernLandingPage('bold');
    const converted = convertLandingPageToSite(
      source({
        ...landing,
        embed: { ...landing.embed, code: '<iframe src="https://a.example.com/' + 'x'.repeat(6000) + '"></iframe>' }
      })
    );

    expect(
      converted.homeDocument.sections.some((section) =>
        section.columns[0].blocks.some((block) => block.type === 'embed')
      )
    ).toBe(false);
  });
});

describe('system pages', () => {
  it('creates the catalogue, course template and not found pages', () => {
    const pages = buildSiteSystemPages();

    expect(pages.map(({ kind, slug }) => ({ kind, slug }))).toEqual([
      { kind: 'CATALOG', slug: 'courses' },
      { kind: 'COURSE_TEMPLATE', slug: 'course' },
      { kind: 'NOT_FOUND', slug: '404' }
    ]);
    expect(blockTypes(pages[0].document)).toContain('course-catalog');
    expect(blockTypes(pages[1].document)).toEqual(
      expect.arrayContaining(['course-hero', 'course-curriculum', 'course-pricing'])
    );
    expect(blockTypes(pages[2].document)).toEqual(['heading', 'button-group']);
  });
});
