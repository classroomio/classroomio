import type { TPublicSiteCourse } from '@cio/utils/validation/site';

export function publicCourseFixture(overrides: Partial<TPublicSiteCourse> = {}): TPublicSiteCourse {
  return {
    id: 'course-1',
    slug: 'intro-to-data',
    title: 'Intro to Data',
    description: 'Learn the basics of data analysis.',
    bannerImage: 'https://cdn.example.com/banner.jpg',
    type: 'LIVE_CLASS',
    currency: 'USD',
    cost: 120,
    discount: 20,
    showDiscount: true,
    reward: null,
    isSelfEnrollmentOpen: true,
    certificateTemplateUrl: null,
    hasCertificate: true,
    requirements: '<p>A laptop</p>',
    overview: '<p>About the course</p>',
    goals: '<p>Goals</p>',
    skills: ['SQL'],
    tools: [],
    instructor: { name: 'Ada', role: 'Lead', imgUrl: null, description: null, coursesNo: 3 },
    reviews: [
      { id: '1', name: 'Bo', avatarUrl: '', rating: 4, description: 'Good', createdAt: 1_700_000_000_000 },
      { id: '2', name: 'Cy', avatarUrl: '', rating: 5, description: 'Great', createdAt: null }
    ],
    sectionDisplay: {},
    grouped: true,
    sections: [
      {
        id: 's1',
        title: 'Basics',
        items: [
          { id: 'l1', title: 'Welcome', kind: 'lesson' },
          { id: 'e1', title: 'Quiz', kind: 'exercise' }
        ]
      },
      { id: 'standalone-l2', title: 'Wrap up', items: [], standalone: 'lesson' }
    ],
    publicFirstItemSlug: null,
    ...overrides
  };
}
