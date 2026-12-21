export interface LibraryCourse {
  id: string;
  title: string;
  lessons: number;
  image: string;
}

export interface AcademyTheme {
  background: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  line: string;
  headingFont: string;
  radius: string;
  buttonRadius: string;
}

export interface Academy {
  id: string;
  name: string;
  domain: string;
  audience: string;
  kind: string;
  initials: string;
  learners: number;
  headline: string;
  cta: string;
  nav: string[];
  photo: string;
  person: string;
  personName: string;
  personRole: string;
  faces: string[];
  courseIds: string[];
  theme: AcademyTheme;
}

export const libraryCourses: LibraryCourse[] = [
  { id: 'fundamentals', title: 'Product fundamentals', lessons: 8, image: '/home/images/onboarding.jpg' },
  { id: 'security', title: 'Security and data handling', lessons: 7, image: '/home/images/team-office-laptop.jpg' },
  { id: 'admin', title: 'Admin essentials', lessons: 6, image: '/home/images/plugin-pick.jpg' },
  { id: 'reports', title: 'Reports and dashboards', lessons: 5, image: '/home/images/analytics.jpg' },
  { id: 'release', title: 'Selling the spring release', lessons: 4, image: '/home/images/workshop.jpg' },
  { id: 'handbook', title: 'How we work', lessons: 6, image: '/home/images/team-meeting.jpg' }
];

export const academies: Academy[] = [
  {
    id: 'team',
    name: 'Acme Team',
    domain: 'team.acme.com',
    audience: 'Your team',
    kind: 'Team academy',
    initials: 'AT',
    learners: 86,
    headline: 'Your first 90 days, in one place.',
    cta: 'Continue learning',
    nav: ['Handbook', 'Courses', 'Teams'],
    photo: '/home/images/team-laptops.jpg',
    person: '/home/images/team-7.jpg',
    personName: 'Kofi',
    personRole: 'Support engineer',
    faces: ['/home/images/av-b.jpg', '/home/images/av-d.jpg', '/home/images/av-f.jpg'],
    courseIds: ['handbook', 'fundamentals', 'security', 'release'],
    theme: {
      background: '#101216',
      surface: '#1b1e24',
      text: '#f3f3f1',
      muted: '#989ba3',
      accent: '#d6ff5c',
      onAccent: '#101216',
      line: '#2a2e36',
      headingFont: "ui-monospace, 'SF Mono', Menlo, monospace",
      radius: '4px',
      buttonRadius: '4px'
    }
  },
  {
    id: 'customers',
    name: 'Acme Academy',
    domain: 'learn.acme.com',
    audience: 'Your customers',
    kind: 'Customer academy',
    initials: 'AA',
    learners: 2410,
    headline: 'Get more out of Acme.',
    cta: 'Browse courses',
    nav: ['Courses', 'Certification', 'Community'],
    photo: '/home/images/plugin-pick.jpg',
    person: '/home/images/how-it-works-host.jpg',
    personName: 'Ngozi',
    personRole: 'Customer, operations lead',
    faces: ['/home/images/av-a.jpg', '/home/images/av-c.jpg', '/home/images/av-e.jpg'],
    courseIds: ['fundamentals', 'admin', 'reports'],
    theme: {
      background: '#ffffff',
      surface: '#eef3fd',
      text: '#0e0f13',
      muted: '#6b6e76',
      accent: '#0542cc',
      onAccent: '#ffffff',
      line: '#e4e8f0',
      headingFont: 'inherit',
      radius: '12px',
      buttonRadius: '10px'
    }
  },
  {
    id: 'partners',
    name: 'Acme Partner Hub',
    domain: 'partners.acme.com',
    audience: 'Your partners',
    kind: 'Partner academy',
    initials: 'AP',
    learners: 140,
    headline: 'Sell Acme with confidence.',
    cta: 'Start certification',
    nav: ['Sales plays', 'Certification', 'Deal desk'],
    photo: '/home/images/hero-boardroom.jpg',
    person: '/home/images/team-6.jpg',
    personName: 'Adaeze',
    personRole: 'Reseller, account manager',
    faces: ['/home/images/av-f.jpg', '/home/images/av-a.jpg', '/home/images/av-d.jpg'],
    courseIds: ['fundamentals', 'admin', 'release', 'security'],
    theme: {
      background: '#f5efe4',
      surface: '#ebe2d1',
      text: '#1c2a21',
      muted: '#6d6a5e',
      accent: '#1f6f4a',
      onAccent: '#f5efe4',
      line: '#ddd2bd',
      headingFont: "Georgia, 'Times New Roman', serif",
      radius: '14px',
      buttonRadius: '999px'
    }
  }
];

export function getCourse(courseId: string) {
  return libraryCourses.find((course) => course.id === courseId)!;
}

/**
 * Returns the inline CSS custom properties that paint a mock academy in its own brand.
 */
export function themeStyle(theme: AcademyTheme) {
  return [
    `--ac-bg: ${theme.background}`,
    `--ac-surface: ${theme.surface}`,
    `--ac-text: ${theme.text}`,
    `--ac-muted: ${theme.muted}`,
    `--ac-accent: ${theme.accent}`,
    `--ac-on-accent: ${theme.onAccent}`,
    `--ac-line: ${theme.line}`,
    `--ac-heading: ${theme.headingFont}`,
    `--ac-radius: ${theme.radius}`,
    `--ac-button-radius: ${theme.buttonRadius}`
  ].join('; ');
}
