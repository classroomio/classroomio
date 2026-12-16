import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { CourseItem, LandingPageHero } from '@cio/ui/custom/org-landing-page/types';

const { default: CorporateHero } = await import('@cio/ui/custom/org-landing-page/corporate/hero.svelte');
const { default: VibrantHero } = await import('@cio/ui/custom/org-landing-page/vibrant/hero.svelte');
const { default: EditorialHero } = await import('@cio/ui/custom/org-landing-page/editorial/hero.svelte');

const HERO_IMAGE = 'https://cdn.example.org/uploads/hero-artwork.png';
const HERO_VIDEO_URL = 'https://cdn.example.org/uploads/hero-intro.mp4';

const navigation = createRawSnippet(() => ({ render: () => '<nav></nav>' }));

function makeHero(overrides: Partial<LandingPageHero> = {}): LandingPageHero {
  return {
    heading: 'Learn with us',
    subheading: 'Courses for every team',
    primaryAction: { label: 'Browse courses', href: '/courses' },
    ...overrides
  } as LandingPageHero;
}

const featuredCourse = {
  id: 'course-1',
  title: 'Onboarding 101',
  description: 'Get started with the product',
  slug: 'onboarding-101',
  cost: 0,
  currency: 'USD'
} as unknown as CourseItem;

const themes = [
  { name: 'corporate', component: CorporateHero, props: { orgName: 'Acme Academy' } },
  { name: 'vibrant', component: VibrantHero, props: {} },
  { name: 'editorial', component: EditorialHero, props: { courses: [] } }
] as const;

function renderHero(theme: (typeof themes)[number], hero: LandingPageHero, extra: Record<string, unknown> = {}) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return render(theme.component as any, { props: { ...theme.props, hero, navigation, ...extra } }).body;
}

describe.each(themes)('$name landing hero', (theme) => {
  it('renders the uploaded hero image', () => {
    const body = renderHero(theme, makeHero({ image: HERO_IMAGE }));

    expect(body).toContain(`src="${HERO_IMAGE}"`);
  });

  it('renders no hero image when none is set', () => {
    const body = renderHero(theme, makeHero());

    expect(body).not.toContain('<img');
  });

  it('shows the hero video in place of the image when both are set', () => {
    const body = renderHero(theme, makeHero({ image: HERO_IMAGE, video: { url: HERO_VIDEO_URL } }));

    expect(body).not.toContain(HERO_IMAGE);
  });
});

describe('editorial landing hero with a featured course', () => {
  const editorial = themes[2];

  it('keeps the featured course card and uses the hero image as its backdrop', () => {
    const body = renderHero(editorial, makeHero({ image: HERO_IMAGE }), { courses: [featuredCourse] });

    expect(body).toContain('Onboarding 101');
    expect(body).toContain(`src="${HERO_IMAGE}"`);
    expect(body).not.toContain('radial-gradient(60% 80% at 20% 30%');
  });

  it('keeps the gradient backdrop when there is no hero image', () => {
    const body = renderHero(editorial, makeHero(), { courses: [featuredCourse] });

    expect(body).toContain('Onboarding 101');
    expect(body).toContain('radial-gradient(60% 80% at 20% 30%');
  });

  it('shows the hero image when the featured course is hidden', () => {
    const body = renderHero(editorial, makeHero({ image: HERO_IMAGE }), {
      courses: [featuredCourse],
      showFeaturedCourse: false
    });

    expect(body).not.toContain('Onboarding 101');
    expect(body).toContain(`src="${HERO_IMAGE}"`);
  });
});
