import { describe, expect, it } from 'vitest';
import { buildSiteCourseTemplateData } from '@cio/ui/custom/site-builder';

import { publicCourseFixture } from './course-fixture';

const input = (overrides: Partial<Parameters<typeof buildSiteCourseTemplateData>[0]> = {}) => ({
  course: publicCourseFixture(),
  orgName: 'Acme Academy',
  orgAvatarUrl: 'https://cdn.example.com/logo.png',
  enrollHref: '/course/intro-to-data/enroll',
  ...overrides
});

describe('buildSiteCourseTemplateData', () => {
  it('points the enroll buttons at the dashboard enroll route on the same host', () => {
    const data = buildSiteCourseTemplateData(input());

    expect(data.hero.primaryAction).toMatchObject({ href: '/course/intro-to-data/enroll', label: 'Buy Now' });
    expect(data.pricing.ctaHref).toBe('/course/intro-to-data/enroll');
    expect(data.pricing.ctaDisabled).toBe(false);
  });

  it('labels a free course Enroll Now', () => {
    const data = buildSiteCourseTemplateData(input({ course: publicCourseFixture({ cost: 0 }) }));

    expect(data.hero.primaryAction.label).toBe('Enroll Now');
  });

  it('switches the call to action to Continue learning for an enrolled learner', () => {
    const data = buildSiteCourseTemplateData(input({ continueHref: '/courses/course-1' }));

    expect(data.hero.primaryAction).toMatchObject({ label: 'Continue learning', href: '/courses/course-1' });
    expect(data.pricing).toMatchObject({ ctaLabel: 'Continue learning', ctaHref: '/courses/course-1' });
    expect(data.pricing.ctaDisabled).toBe(false);
  });

  it('disables the button when self-enrollment is closed, but not for an enrolled learner', () => {
    const closed = publicCourseFixture({ isSelfEnrollmentOpen: false });

    expect(buildSiteCourseTemplateData(input({ course: closed })).pricing.ctaDisabled).toBe(true);
    expect(
      buildSiteCourseTemplateData(input({ course: closed, continueHref: '/courses/course-1' })).pricing.ctaDisabled
    ).toBe(false);
  });

  it('builds the curriculum with lessons, exercise counts and standalone modules', () => {
    const { curriculum, socialProof, facts } = buildSiteCourseTemplateData(input());

    expect(curriculum.grouped).toBe(true);
    expect(curriculum.sections[0]).toMatchObject({
      title: 'Basics',
      lessons: [{ id: 'l1', title: 'Welcome' }],
      exerciseCount: 1
    });
    expect(curriculum.sections[1]).toMatchObject({ standalone: 'lesson', items: [] });
    expect(socialProof.lessons).toBe(2);
    expect(facts?.lessons).toBe('2');
  });

  it('computes the average rating and the visible reviews', () => {
    const { reviews, hero } = buildSiteCourseTemplateData(input());

    expect(reviews.averageRating).toBe(4.5);
    expect(reviews.items).toHaveLength(2);
    expect(hero.stats).toContainEqual({ label: 'Rating', value: '4.5' });
  });

  it('hides sections the course turns off and keeps the instructor fallback to the org', () => {
    const course = publicCourseFixture({
      sectionDisplay: { '#requirement': false, '#reviews': false },
      instructor: null
    });
    const data = buildSiteCourseTemplateData(input({ course }));

    expect(data.info.requirements).toBeUndefined();
    expect(data.info.goals).toBe('<p>Goals</p>');
    expect(data.reviews.items).toEqual([]);
    expect(data.instructor).toMatchObject({ name: 'Acme Academy', imgUrl: 'https://cdn.example.com/logo.png' });
  });

  it('labels the course type and falls back to self paced', () => {
    expect(buildSiteCourseTemplateData(input()).socialProof.type).toBe('Live class');
    expect(buildSiteCourseTemplateData(input({ course: publicCourseFixture({ type: null }) })).socialProof.type).toBe(
      'Self paced'
    );
  });
});
