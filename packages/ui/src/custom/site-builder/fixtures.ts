import {
  ZSiteChrome,
  ZSitePageDocument,
  type TSiteBlockType,
  type TSiteChrome,
  type TSitePageDocument,
  type TSiteTheme
} from '@cio/utils/validation/site';

import type { SiteBlockData, SiteCourseItem, SiteCourseTemplateData, SiteRenderData } from './types';

type RawBlock = {
  id: string;
  kind: 'block';
  type: TSiteBlockType;
  props: Record<string, unknown>;
  variant?: string;
  hidden?: Record<string, boolean>;
  anchor?: string;
};

type SectionOptions = {
  id?: string;
  background?: 'none' | 'surface' | 'accent' | 'dark';
  paddingY?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  paddingYMobile?: 'none' | 'sm' | 'md' | 'lg' | 'xl';
  width?: 'contained' | 'wide' | 'full';
  layout?: string;
  anchor?: string;
  animation?: 'none' | 'fade' | 'slide-up';
  decoration?: 'none' | 'glow' | 'grid' | 'dots' | 'aurora';
};

const unsplash = (photo: string, width = 1200) =>
  'https://images.unsplash.com/photo-' + photo + '?auto=format&fit=crop&w=' + width + '&q=70';

const pageLink = (slug: string) => ({ kind: 'page', value: slug });
const courseLink = (slug: string) => ({ kind: 'course', value: slug });

function createBuilders() {
  let sequence = 0;
  const uid = (prefix = 'n') => prefix + ++sequence;

  const block = (
    type: TSiteBlockType,
    props: Record<string, unknown>,
    options: { id?: string; variant?: string; hidden?: Record<string, boolean>; anchor?: string } = {}
  ): RawBlock => ({ kind: 'block', type, props, ...options, id: options.id ?? uid('b') });

  const section = (columns: RawBlock[][], options: SectionOptions = {}) => ({
    id: options.id ?? uid('s'),
    kind: 'section' as const,
    anchor: options.anchor,
    style: {
      background: options.background ?? 'none',
      paddingY: {
        desktop: options.paddingY ?? 'md',
        ...(options.paddingYMobile ? { mobile: options.paddingYMobile } : {})
      },
      width: options.width ?? 'contained',
      ...(options.animation ? { animation: options.animation } : {}),
      ...(options.decoration ? { decoration: options.decoration } : {})
    },
    columns: columns.map((blocks) => ({ id: uid('c'), kind: 'column' as const, blocks })),
    ...(options.layout ? { layout: { desktop: options.layout } } : {})
  });

  const button = (label: string, link: Record<string, string>, variant = 'primary', icon?: string) => ({
    id: uid('btn'),
    label,
    link,
    variant,
    ...(icon ? { icon } : {})
  });

  return { block, section, button };
}

export const uptrailCourses: SiteCourseItem[] = [
  {
    id: 'c1',
    slug: 'digital-marketing-bootcamp',
    title: 'Digital Marketing Bootcamp',
    description:
      'Fast-track your digital marketing career with 12 weeks of live mentoring, hands-on portfolio campaigns and job placement coaching.',
    bannerImage: unsplash('1522071820081-009f0129c71c', 900),
    type: 'LIVE_CLASS',
    typeLabel: 'Bootcamp',
    cost: 1495,
    currency: 'GBP',
    duration: '12 weeks',
    level: 'Beginner friendly',
    rating: 4.8,
    lessonCount: 36,
    totalStudents: 612,
    tags: [{ id: 't1', name: 'Digital', slug: 'digital' }],
    chips: ['SEO & SEM', 'Content strategy', 'Google Analytics 4']
  },
  {
    id: 'c2',
    slug: 'business-analysis-bootcamp',
    title: 'Business Analysis Bootcamp',
    description:
      'Become a job-ready Business Analyst in 12 weeks. Learn requirements gathering, process modelling, Agile/Scrum and stakeholder management.',
    bannerImage: unsplash('1552664730-d307ca884978', 900),
    type: 'LIVE_CLASS',
    typeLabel: 'Bootcamp',
    cost: 1695,
    currency: 'GBP',
    duration: '12 weeks',
    level: 'Beginner friendly',
    rating: 4.9,
    lessonCount: 40,
    totalStudents: 538,
    tags: [{ id: 't2', name: 'Business', slug: 'business' }],
    chips: ['Requirements engineering', 'Agile & Scrum', 'Jira & Confluence']
  },
  {
    id: 'c3',
    slug: 'comptia-data-plus',
    title: 'CompTIA Data+ Certification Programme',
    description:
      'Earn a globally recognised data certification in just 3 months, combining weekly live mentoring, hands-on projects and full exam preparation.',
    bannerImage: unsplash('1573496359142-b8d87734a5a2', 900),
    type: 'LIVE_CLASS',
    typeLabel: 'Certification',
    cost: 1295,
    currency: 'GBP',
    duration: '3 months',
    level: 'Beginner friendly',
    rating: 4.7,
    lessonCount: 28,
    totalStudents: 291,
    tags: [{ id: 't3', name: 'Data', slug: 'data' }],
    chips: ['Data concepts', 'Data analysis', 'Exam prep']
  },
  {
    id: 'c4',
    slug: 'ai-data-analyst-bootcamp',
    title: 'AI Data Analyst Bootcamp',
    description:
      'A 6-week, hands-on experience using Python, SQL, BI tools and AI to analyse real datasets and present insights.',
    bannerImage: unsplash('1555949963-ff9fe0c870eb', 900),
    type: 'LIVE_CLASS',
    typeLabel: 'Bootcamp',
    cost: 1195,
    currency: 'GBP',
    duration: '6 weeks',
    level: 'Beginner friendly',
    rating: 4.8,
    lessonCount: 24,
    totalStudents: 402,
    tags: [{ id: 't3', name: 'Data', slug: 'data' }],
    chips: ['Python', 'SQL', 'Power BI']
  },
  {
    id: 'c5',
    slug: 'ai-data-analyst-career-programme',
    title: 'Data Career Programme: Data Analytics, Data Science & AI',
    description:
      'A comprehensive 6-month, part-time pathway taking you from spreadsheets and SQL to machine learning and applied AI.',
    bannerImage: unsplash('1531482615713-2afd69097998', 900),
    type: 'LIVE_CLASS',
    typeLabel: 'Career programme',
    cost: 3495,
    currency: 'GBP',
    duration: '6 months',
    level: 'Beginner friendly',
    rating: 4.9,
    lessonCount: 96,
    totalStudents: 188,
    tags: [{ id: 't3', name: 'Data', slug: 'data' }],
    chips: ['Excel', 'SQL', 'Python', 'Machine learning']
  }
];

export const uptrailReviews = [
  {
    id: 'r1',
    name: 'Amelia Brooks',
    rating: 5,
    description:
      'I went from retail management to my first analyst role in four months. The mentors genuinely cared about my progress.'
  },
  {
    id: 'r2',
    name: 'Samuel Adeyemi',
    rating: 5,
    description: 'Live sessions, real projects and a community that answers at midnight. Worth every pound.'
  },
  {
    id: 'r3',
    name: 'Priya Shah',
    rating: 4,
    description: 'The CV and mock interview support made the difference. I had three offers within six weeks.'
  }
];

export const uptrailPosts = [
  {
    id: 'p1',
    slug: 'data-analyst-jobs-uk',
    title: 'Data Analyst Jobs in the UK: Where They Are and How to Find Them',
    excerpt: 'Where the roles are, what they pay and how to stand out as a career switcher.',
    cover: unsplash('1551288049-bebda4e38f71', 800),
    readMinutes: 8
  },
  {
    id: 'p2',
    slug: 'bootcamps-vs-degrees',
    title: 'Bootcamps vs Degrees: Which Route Into Data Is Right for You?',
    excerpt: 'An honest comparison of cost, time and outcomes.',
    cover: unsplash('1460925895917-afdab827c52f', 800),
    readMinutes: 6
  },
  {
    id: 'p3',
    slug: 'best-data-courses-uk',
    title: 'The Best Data Analytics Courses in the UK in 2026',
    excerpt: 'What to look for before you commit to a programme.',
    cover: unsplash('1488190211105-8b0e65b80b4e', 800),
    readMinutes: 10
  }
];

export const uptrailInstructors = [
  {
    id: 'i1',
    name: 'Priya Nair',
    role: 'Senior Data Analyst',
    company: 'ex-Barclays',
    avatar: unsplash('1573497019940-1c28c88b4f3e', 400),
    bio: '9 years in retail banking analytics. Leads the Data Career Programme clinics.'
  },
  {
    id: 'i2',
    name: 'Daniel Whitfield',
    role: 'Lead Business Analyst',
    company: 'ex-Siemens',
    avatar: unsplash('1507003211169-0a1dd7228f2d', 400),
    bio: 'Runs the Business Analysis Bootcamp and mentors every BA cohort.'
  },
  {
    id: 'i3',
    name: 'Amara Okafor',
    role: 'Head of Digital Marketing',
    company: 'ex-ASDA',
    avatar: unsplash('1494790108377-be9c29b29330', 400),
    bio: 'Built paid and organic programmes for FTSE 250 retail brands.'
  }
];

export const UPTRAIL_BLOCK_IDS = {
  courses: 'home-courses',
  posts: 'home-posts',
  stories: 'home-stories'
} as const;

export const uptrailRenderData: SiteRenderData = {
  [UPTRAIL_BLOCK_IDS.courses]: { courses: uptrailCourses },
  [UPTRAIL_BLOCK_IDS.posts]: { posts: uptrailPosts },
  [UPTRAIL_BLOCK_IDS.stories]: { reviews: uptrailReviews }
};

export const uptrailTheme: TSiteTheme = {
  preset: 'custom',
  base: 'minimal',
  overrides: {
    '--landing-accent': '#4f46e5',
    '--landing-accent-fg': '#ffffff',
    '--landing-button-primary-bg': '#0f172a',
    '--landing-button-primary-fg': '#ffffff',
    '--landing-dark-bg': '#0f172a',
    '--landing-font-heading': 'Fraunces',
    '--landing-font-body': 'Inter',
    '--landing-radius-card': 'xl',
    '--landing-radius-pill': 'full'
  }
};

export const uptrailChrome: TSiteChrome = ZSiteChrome.parse({
  profile: { name: 'Uptrail', sameAs: ['https://linkedin.com/company/uptrail'] },
  header: {
    logo: { text: 'Uptrail' },
    sticky: true,
    items: [
      {
        id: 'h1',
        kind: 'mega',
        label: 'Programmes',
        columns: [
          {
            id: 'm1',
            heading: 'Career Programmes',
            link: pageLink('programmes'),
            items: [
              {
                id: 'm1a',
                label: 'Data Career Programme: Data Analytics, Data Science & AI',
                description:
                  'A comprehensive 6-month, part-time pathway from spreadsheets and SQL to machine learning.',
                link: courseLink('ai-data-analyst-career-programme')
              }
            ],
            more: { label: 'View all career programmes', link: pageLink('programmes') }
          },
          {
            id: 'm2',
            heading: 'Bootcamps',
            link: pageLink('programmes'),
            items: [
              {
                id: 'm2a',
                label: 'Digital Marketing Bootcamp',
                description: 'Fast-track your digital marketing career with 12 weeks of live mentoring.',
                link: courseLink('digital-marketing-bootcamp')
              },
              {
                id: 'm2b',
                label: 'Business Analysis Bootcamp',
                description: 'Become a job-ready Business Analyst in 12 weeks.',
                link: courseLink('business-analysis-bootcamp')
              },
              {
                id: 'm2c',
                label: 'AI Data Analyst Bootcamp',
                description: 'A 6-week, hands-on experience using Python, SQL, BI tools and AI.',
                link: courseLink('ai-data-analyst-bootcamp')
              }
            ],
            more: { label: 'View all bootcamps', link: pageLink('programmes') }
          },
          {
            id: 'm3',
            heading: 'Certifications',
            link: pageLink('programmes'),
            items: [
              {
                id: 'm3a',
                label: 'CompTIA Data+ Certification Programme',
                description: 'Earn a globally recognised data certification in just 3 months.',
                link: courseLink('comptia-data-plus')
              }
            ],
            more: { label: 'View all certifications', link: pageLink('programmes') }
          }
        ],
        promo: {
          title: 'Not sure where to start?',
          text: 'Book a free career consultation and get personalised guidance on the right path for you.',
          button: { label: 'Book Consultation', link: pageLink('consultation') }
        }
      },
      {
        id: 'h2',
        kind: 'dropdown',
        label: 'For Business',
        children: [
          {
            id: 'h2a',
            label: 'Workforce Training',
            description: 'Upskill your employees through live, expert-led programmes.',
            link: pageLink('business')
          },
          {
            id: 'h2b',
            label: 'Hire Talent',
            description: 'Access trained, job-ready early-career professionals.',
            link: pageLink('hire')
          }
        ]
      },
      { id: 'h3', kind: 'link', label: 'Success Stories', link: pageLink('success-stories') },
      { id: 'h4', kind: 'link', label: 'Blog', link: pageLink('blog') },
      { id: 'h5', kind: 'link', label: 'Community', link: pageLink('community') },
      { id: 'h6', kind: 'link', label: 'About', link: pageLink('about') }
    ],
    secondaryLink: { label: 'Contact', link: pageLink('contact') },
    cta: { label: 'Book a Career Consultation', link: pageLink('consultation'), variant: 'dark' }
  },
  announcement: {
    enabled: true,
    badge: 'New',
    text: 'Data Career Programme: Data Analytics, Data Science & AI – Job Placement Support',
    linkLabel: 'View programme',
    link: courseLink('ai-data-analyst-career-programme'),
    tone: 'dark',
    dismissible: true
  },
  footer: {
    brand: {
      tagline:
        'Live, mentor-led career programmes helping graduates and career switchers break into data, business and digital roles.',
      copyright: '© 2026 Uptrail Ltd',
      socials: [
        { platform: 'linkedin', href: 'https://linkedin.com/company/uptrail' },
        { platform: 'instagram', href: 'https://instagram.com/uptrail' },
        { platform: 'youtube', href: 'https://youtube.com/@uptrail' }
      ]
    },
    columns: [
      {
        id: 'f1',
        heading: 'Bootcamps',
        links: [
          { id: 'f1a', label: 'Digital Marketing', link: courseLink('digital-marketing-bootcamp') },
          { id: 'f1b', label: 'Business Analysis', link: courseLink('business-analysis-bootcamp') },
          { id: 'f1c', label: 'AI Data Analyst', link: courseLink('ai-data-analyst-bootcamp') }
        ]
      },
      {
        id: 'f2',
        heading: 'For Business',
        links: [
          { id: 'f2a', label: 'Workforce Training', link: pageLink('business') },
          { id: 'f2b', label: 'Hire Talent', link: pageLink('hire') },
          { id: 'f2c', label: 'Book Discovery Call', link: pageLink('consultation') }
        ]
      },
      {
        id: 'f3',
        heading: 'Company',
        links: [
          { id: 'f3a', label: 'Success Stories', link: pageLink('success-stories') },
          { id: 'f3b', label: 'Community', link: pageLink('community') },
          { id: 'f3c', label: 'About', link: pageLink('about') },
          { id: 'f3d', label: 'Contact', link: pageLink('contact') }
        ]
      }
    ],
    bottom: {
      links: [
        { id: 'fb1', label: 'Privacy Policy', link: pageLink('privacy') },
        { id: 'fb2', label: 'Terms & Conditions', link: pageLink('terms') }
      ]
    }
  },
  cookieBanner: {
    enabled: true,
    title: 'We value your privacy',
    text: 'We use cookies to make this site work and, with your consent, to understand how it is used.',
    privacyLink: pageLink('privacy')
  },
  floatingContact: {
    enabled: true,
    channel: 'whatsapp',
    link: { kind: 'url', value: 'https://wa.me/447000000000' },
    label: 'Chat with an adviser'
  }
});

/**
 * The Uptrail home page. With `themeVariants` the hero, header and course list use the active theme's own components; otherwise the generic variants render.
 */
export function createUptrailHome(options: { themeVariants?: boolean } = {}): TSitePageDocument {
  const { block, section, button } = createBuilders();
  const generic = !options.themeVariants;

  return ZSitePageDocument.parse({
    version: 1,
    sections: [
      section(
        [
          [
            block(
              'hero',
              {
                eyebrow: 'Online data analyst, business analysis and digital marketing programmes in the UK',
                title: 'Build Skills That<br><em>Matter</em>',
                text: 'We help graduates and career switchers break into data, business and digital roles.',
                image: { url: unsplash('1573497019940-1c28c88b4f3e', 1600), alt: 'A mentor smiling at a laptop' },
                buttons: [
                  button('View programmes', pageLink('programmes'), 'accent', 'arrow-right'),
                  button('Book a career consultation', pageLink('consultation'), 'secondary')
                ],
                stats: [{ id: 'hs1', value: '1,500+', label: 'learners upskilled and career-ready' }]
              },
              { variant: generic ? 'split' : undefined }
            )
          ]
        ],
        { paddingY: 'lg', paddingYMobile: 'sm' }
      ),
      section(
        [
          [
            block('logo-strip', {
              title: 'Our alumni now work at',
              items: [
                'Visa',
                'Tesco Bank',
                'Siemens',
                'ASDA',
                'Amazon',
                'HSBC',
                'Accenture',
                'Barclays',
                'IBM',
                'Santander'
              ].map((name, index) => ({ id: 'logo' + index, name })),
              marquee: true,
              speed: 'normal',
              grayscale: true
            })
          ]
        ],
        { background: 'surface', paddingY: 'sm' }
      ),
      section(
        [
          [
            block('heading', {
              eyebrow: 'Programmes',
              title: 'Career tracks built<br>for real outcomes.',
              subtitle:
                'Every programme is live, part-time and mentor-led, designed to fit around your life and end with a portfolio that gets you hired.',
              size: 'xl',
              level: 2
            })
          ],
          [
            block('button-group', {
              items: [button('All programmes', pageLink('programmes'), 'secondary', 'arrow-up-right')],
              align: 'right'
            })
          ]
        ],
        { anchor: 'programmes', paddingY: 'lg', layout: '2fr 1fr' }
      ),
      section(
        [
          [
            block(
              'course-grid',
              {
                query: {
                  source: 'all',
                  sort: 'featured',
                  limit: 5,
                  fields: ['image', 'tag', 'description', 'duration', 'chips']
                },
                ctaLabel: 'Explore'
              },
              { id: UPTRAIL_BLOCK_IDS.courses, variant: generic ? 'grid' : undefined }
            )
          ]
        ],
        { paddingY: 'none' }
      ),
      section(
        [
          [
            block('heading', {
              eyebrow: 'Latest guides',
              title: 'Free guides to starting a data career.',
              size: 'lg',
              level: 2
            }),
            block(
              'posts',
              { query: { source: 'latest', limit: 3, fields: ['cover', 'excerpt', 'readTime'] } },
              { id: UPTRAIL_BLOCK_IDS.posts, variant: 'joined' }
            ),
            block('button-group', { items: [button('All guides', pageLink('blog'), 'tertiary', 'arrow-right')] })
          ]
        ],
        { paddingY: 'lg' }
      ),
      section(
        [
          [
            block('heading', {
              eyebrow: 'Learner stories',
              title: 'Careers changed,<br>in their own words.',
              size: 'xl',
              level: 2
            }),
            block(
              'testimonials',
              { source: 'reviews', limit: 3, items: [] },
              { id: UPTRAIL_BLOCK_IDS.stories, variant: 'cards' }
            ),
            block('button-group', { items: [button('Read all reviews', pageLink('success-stories'), 'secondary')] })
          ]
        ],
        { anchor: 'stories', background: 'surface', paddingY: 'lg' }
      ),
      section(
        [
          [
            block('heading', {
              eyebrow: 'Community',
              title: 'You will never<br>job-hunt alone.',
              subtitle:
                'Every Uptrail learner joins our private Discord, a living network of mentors, peers and alumni who have been exactly where you are.',
              size: 'xl',
              level: 2
            }),
            block('button-group', { items: [button('Explore the community', pageLink('community'), 'secondary')] })
          ],
          [
            block(
              'icon-list',
              {
                columns: 2,
                items: [
                  {
                    id: 'ic1',
                    icon: 'users',
                    title: 'Networking',
                    text: 'Meet 1,500+ peers and alumni across 60+ countries and every track.'
                  },
                  {
                    id: 'ic2',
                    icon: 'book',
                    title: 'Peer learning',
                    text: 'Study groups, accountability pods and live Q&A every week.'
                  },
                  {
                    id: 'ic3',
                    icon: 'file',
                    title: 'Resume reviews',
                    text: 'Get your CV and portfolio torn apart, kindly, before you apply.'
                  },
                  {
                    id: 'ic4',
                    icon: 'message',
                    title: 'Job discussions',
                    text: 'A live feed of roles, referrals and interview debriefs.'
                  }
                ]
              },
              { variant: 'cards' }
            )
          ]
        ],
        { anchor: 'community', paddingY: 'lg', layout: '1fr 1fr' }
      ),
      section(
        [
          [
            block(
              'faq',
              {
                eyebrow: 'FAQs',
                title: 'Questions before you start?',
                subtitle: 'The short answers. Anything else, talk to an adviser.',
                items: [
                  {
                    id: 'q1',
                    question: 'Do I need any experience to join?',
                    answer:
                      'No. Every programme starts from the basics and is built for graduates and career switchers.'
                  },
                  {
                    id: 'q2',
                    question: 'How much time do I need each week?',
                    answer:
                      'Plan on 8 to 10 hours: one live mentor-led session, a hands-on project block and optional drop-in clinics.'
                  },
                  {
                    id: 'q3',
                    question: 'Will I get help finding a job?',
                    answer:
                      'Yes. Every learner gets CV and LinkedIn reviews, mock interviews and introductions to hiring partners.'
                  },
                  {
                    id: 'q4',
                    question: 'Can I pay in instalments?',
                    answer: 'You can pay upfront or split the fee across monthly instalments with no interest.'
                  }
                ]
              },
              { variant: 'split' }
            )
          ]
        ],
        { background: 'surface', paddingY: 'lg' }
      ),
      section(
        [
          [
            block('heading', {
              eyebrow: 'For employers',
              title: 'Hire mentor-vetted,<br>job-ready talent.',
              subtitle:
                'Forward-thinking teams partner with Uptrail to build diverse, high-performing data, business and digital functions.',
              size: 'xl',
              level: 2
            }),
            block(
              'feature-grid',
              {
                columns: 3,
                items: [
                  {
                    id: 'e1',
                    icon: 'rocket',
                    title: 'Job-ready from day one',
                    text: 'Candidates ship real projects during the programme, so they arrive with proof of skill.'
                  },
                  {
                    id: 'e2',
                    icon: 'clock',
                    title: 'Hire in days, not months',
                    text: 'Tell us the role and we shortlist vetted, mentor-assessed talent matched to your stack.'
                  },
                  {
                    id: 'e3',
                    icon: 'pound',
                    title: 'Zero upfront cost',
                    text: 'No placement fees to browse our talent pool. You only invest once you find the right person.'
                  }
                ]
              },
              { variant: 'cards' }
            ),
            block('button-group', { items: [button('Partner with Uptrail', pageLink('hire'), 'accent')] })
          ]
        ],
        { background: 'dark', paddingY: 'lg' }
      ),
      section(
        [
          [
            block('cta-band', {
              title: 'Start your career journey today.',
              text: 'Book a free consultation with our career team, or jump straight in and apply to the next cohort.',
              buttons: [
                button('View programmes', pageLink('programmes'), 'light'),
                button('Book career consultation', pageLink('consultation'), 'secondary')
              ],
              align: 'center',
              tone: 'accent'
            })
          ]
        ],
        { paddingY: 'lg', animation: 'slide-up' }
      )
    ]
  });
}

export const uptrailHomeDocument: TSitePageDocument = createUptrailHome();
export const uptrailThemeHomeDocument: TSitePageDocument = createUptrailHome({ themeVariants: true });

export const uptrailCourseTemplate: SiteCourseTemplateData = {
  course: uptrailCourses[1],
  hero: {
    heading: 'Business Analysis Bootcamp',
    subheading: 'Become a job-ready Business Analyst in 12 weeks with live mentoring and real projects.',
    primaryAction: { label: 'Enroll now', href: '#pricing' },
    image: unsplash('1552664730-d307ca884978', 1200)
  } as SiteCourseTemplateData['hero'],
  socialProof: {
    rating: 4.9,
    lessons: 40,
    type: 'Live class',
    hasCertificate: true
  } as SiteCourseTemplateData['socialProof'],
  info: {
    requirements: '<p>A laptop and a curious mind. No prior experience needed.</p>',
    description:
      '<p>Learn requirements gathering, process modelling, Agile and stakeholder management through weekly live sessions.</p>',
    goals: '<ul><li>Run discovery workshops</li><li>Model processes in BPMN</li><li>Write user stories</li></ul>',
    certificateUrl: ''
  } as SiteCourseTemplateData['info'],
  curriculum: {
    grouped: true,
    sections: [
      {
        id: 'cs1',
        title: 'Foundations of business analysis',
        lessons: [
          { id: 'l1', title: 'What a BA does', durationMinutes: 12 },
          { id: 'l2', title: 'Stakeholders and elicitation', durationMinutes: 25 }
        ]
      },
      {
        id: 'cs2',
        title: 'Process modelling',
        lessons: [
          { id: 'l3', title: 'Introduction to BPMN', durationMinutes: 30 },
          { id: 'l4', title: 'Workshop: map a process', durationMinutes: 45 }
        ]
      }
    ]
  } as unknown as SiteCourseTemplateData['curriculum'],
  chips: {
    skills: [
      'Requirements engineering',
      'Process mapping (BPMN)',
      'Agile & Scrum',
      'Stakeholder management',
      'Jira & Confluence'
    ]
  } as unknown as SiteCourseTemplateData['chips'],
  instructor: {
    name: 'Daniel Whitfield',
    role: 'Lead Business Analyst',
    imgUrl: unsplash('1507003211169-0a1dd7228f2d', 400),
    description: '<p>Runs the Business Analysis Bootcamp and mentors every BA cohort.</p>',
    coursesNo: 2
  } as unknown as SiteCourseTemplateData['instructor'],
  reviews: { items: uptrailReviews, averageRating: 4.9 },
  pricing: {
    cost: 1695,
    currency: 'GBP',
    ctaLabel: 'Enroll now',
    ctaHref: '#',
    features: ['Live mentor sessions', 'Portfolio projects', 'Job placement support']
  } as unknown as SiteCourseTemplateData['pricing'],
  facts: {
    type: 'Live class',
    level: 'Beginner friendly',
    duration: '12 weeks',
    lessons: '40',
    students: '538',
    certificate: 'Included'
  }
};

export function createUptrailCoursePage(): TSitePageDocument {
  const { block, section } = createBuilders();

  return ZSitePageDocument.parse({
    version: 1,
    sections: [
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
    ]
  });
}

/**
 * A one-section document holding a single block, for block stories.
 */
export function singleBlockDocument(
  type: TSiteBlockType,
  props: Record<string, unknown> = {},
  options: { id?: string; variant?: string; sectionStyle?: SectionOptions } = {}
): TSitePageDocument {
  const { block, section } = createBuilders();
  const { sectionStyle, ...blockOptions } = options;

  return ZSitePageDocument.parse({
    version: 1,
    sections: [section([[block(type, props, blockOptions)]], { paddingY: 'sm', ...sectionStyle })]
  });
}

/**
 * One document stacking a section per block type, with the resolved data keyed by each block's id.
 */
export function createBlocksShowcase(types: TSiteBlockType[]): { document: TSitePageDocument; data: SiteRenderData } {
  const { block, section } = createBuilders();
  const data: SiteRenderData = {};
  const sections = types.map((type) => {
    const id = 'showcase-' + type;
    const sample = BLOCK_SAMPLES[type];
    if (sample.data) data[id] = sample.data;

    return section([[block(type, sample.props, { id })]], { paddingY: 'sm' });
  });

  return { document: ZSitePageDocument.parse({ version: 1, sections }), data };
}

export type SiteBlockSample = { props: Record<string, unknown>; data?: SiteBlockData };

const sampleButton = {
  id: 'sb',
  label: 'Get started',
  link: { kind: 'url', value: 'https://example.com' },
  variant: 'primary'
};
const secondButton = { ...sampleButton, id: 'sb2', label: 'Learn more', variant: 'secondary' };

/**
 * Sample props, and resolved data for data blocks, for every block type. The block stories render these.
 */
export const BLOCK_SAMPLES: Record<TSiteBlockType, SiteBlockSample> = {
  heading: {
    props: {
      eyebrow: 'Programmes',
      title: 'Career tracks built for <em>real</em> outcomes.',
      subtitle: 'Live, part-time and mentor-led.',
      size: 'xl'
    }
  },
  'rich-text': {
    props: {
      html: '<p>Learners join a <strong>private community</strong> and get <em>weekly</em> mentoring.</p><ul><li>Live sessions</li><li>Portfolio projects</li></ul>'
    }
  },
  'button-group': { props: { items: [sampleButton, secondButton] } },
  image: {
    props: {
      image: { url: unsplash('1522071820081-009f0129c71c', 1000), alt: 'Learners at a workshop' },
      caption: 'A cohort workshop in London'
    }
  },
  video: { props: { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', caption: 'Meet your mentors' } },
  'icon-list': {
    props: {
      columns: 2,
      items: [
        { id: 'a', icon: 'users', title: 'Networking', text: 'Meet peers and alumni.' },
        { id: 'b', icon: 'book', title: 'Peer learning', text: 'Study groups every week.' }
      ]
    }
  },
  eyebrow: { props: { text: 'New cohort starts soon', tone: 'accent' } },
  hero: {
    props: {
      eyebrow: 'Live, mentor-led programmes',
      title: 'Build skills that <em>matter</em>',
      text: 'We help graduates and career switchers break into data roles.',
      image: { url: unsplash('1573497019940-1c28c88b4f3e', 1200), alt: '' },
      buttons: [sampleButton, secondButton],
      stats: [{ id: 's1', value: '1,500+', label: 'learners' }]
    }
  },
  announcement: {
    props: {
      badge: 'New',
      text: 'Data Career Programme now open',
      linkLabel: 'View programme',
      link: pageLink('programmes'),
      tone: 'dark'
    }
  },
  'logo-strip': {
    props: {
      title: 'Our alumni now work at',
      items: ['Visa', 'Siemens', 'ASDA', 'HSBC', 'IBM'].map((name, index) => ({ id: 'l' + index, name })),
      grayscale: true
    }
  },
  stats: {
    props: {
      items: [
        { id: 's1', value: '1,500+', label: 'Learners' },
        { id: 's2', value: '92%', label: 'Complete the programme' },
        { id: 's3', value: '60+', label: 'Countries' }
      ]
    }
  },
  'feature-grid': {
    props: {
      eyebrow: 'Why us',
      title: 'Everything you need',
      columns: 3,
      items: [
        { id: 'f1', icon: 'rocket', title: 'Job-ready', text: 'Real projects from day one.' },
        { id: 'f2', icon: 'clock', title: 'Flexible', text: 'Part-time and recorded.' },
        { id: 'f3', icon: 'award', title: 'Certified', text: 'Recognised credentials.' }
      ]
    }
  },
  bento: {
    props: {
      eyebrow: 'Platform',
      title: 'Built for how cohorts actually learn',
      items: [
        {
          id: 'b1',
          eyebrow: 'Live',
          title: 'Sessions that feel like a studio',
          text: 'Breakouts, shared code and replays in one place.',
          image: { url: 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?w=1200', alt: 'Dashboard' },
          span: 2,
          tall: true
        },
        { id: 'b2', icon: 'zap', title: 'Instant feedback', text: 'Exercises graded in seconds.', span: 1 },
        { id: 'b3', icon: 'users', title: 'Peer review', text: 'Ship work, get reviewed, iterate.', span: 1 },
        { id: 'b4', icon: 'award', title: 'Verified certificates', text: 'Shareable proof of skill.', span: 3 }
      ]
    }
  },
  steps: {
    props: {
      eyebrow: 'How it works',
      title: 'Three steps to your first role',
      items: [
        { id: 's1', title: 'Apply', text: 'Tell us about your goals.' },
        { id: 's2', title: 'Learn', text: 'Live sessions and projects.' },
        { id: 's3', title: 'Get hired', text: 'CV reviews and introductions.' }
      ]
    }
  },
  testimonials: {
    props: {
      eyebrow: 'Learner stories',
      title: 'In their own words',
      limit: 3,
      items: [
        {
          id: 't1',
          name: 'Amelia Brooks',
          role: 'Data Analyst',
          text: 'I went from retail management to my first analyst role in four months.'
        },
        {
          id: 't2',
          name: 'Samuel Adeyemi',
          role: 'Business Analyst',
          text: 'Live sessions, real projects and a community that answers at midnight.'
        },
        { id: 't3', name: 'Priya Shah', text: 'The mock interviews made the difference.' }
      ]
    }
  },
  faq: {
    props: {
      eyebrow: 'FAQs',
      title: 'Questions?',
      items: [
        { id: 'q1', question: 'Do I need experience?', answer: 'No, every programme starts from the basics.' },
        { id: 'q2', question: 'Can I pay in instalments?', answer: 'Yes, interest-free over several months.' }
      ]
    }
  },
  'cta-band': {
    props: {
      title: 'Start your career journey today.',
      text: 'Book a free consultation or apply now.',
      buttons: [sampleButton],
      tone: 'accent'
    }
  },
  'pricing-table': {
    props: {
      eyebrow: 'Pricing',
      title: 'Pick a plan',
      plans: [
        {
          id: 'p1',
          name: 'Self-paced',
          price: '£495',
          period: 'one-off',
          features: ['Recorded lessons', 'Community'],
          button: sampleButton
        },
        {
          id: 'p2',
          name: 'Mentored',
          price: '£1,495',
          period: 'one-off',
          highlight: true,
          features: ['Live mentoring', 'Portfolio review', 'Job support'],
          button: sampleButton
        }
      ]
    }
  },
  comparison: {
    props: {
      eyebrow: 'Compare',
      title: 'Bootcamp vs degree',
      left: { heading: 'Degree', points: ['3 years', 'Theory first'] },
      right: { heading: 'Bootcamp', points: ['12 weeks', 'Projects first', 'Job support'] }
    }
  },
  team: {
    props: {
      eyebrow: 'Mentors',
      title: 'Learn from practitioners',
      members: uptrailInstructors.map((member) => ({
        id: member.id,
        name: member.name,
        role: member.role,
        bio: member.bio,
        avatar: { url: member.avatar, alt: '' }
      }))
    }
  },
  form: {
    props: {
      title: 'Talk to an adviser',
      text: 'We reply within one working day.',
      fields: [
        { id: 'name', type: 'text', label: 'Name', required: true },
        { id: 'email', type: 'email', label: 'Email', required: true },
        { id: 'track', type: 'select', label: 'Interested in', options: ['Data', 'Business', 'Digital'] },
        { id: 'message', type: 'textarea', label: 'Message' },
        { id: 'consent', type: 'checkbox', label: 'I agree to be contacted' }
      ],
      submitLabel: 'Send message'
    }
  },
  embed: { props: { code: '', height: 240 } },
  html: { props: { html: '<p>Custom</p>', height: 200 } },
  'course-grid': {
    props: {
      eyebrow: 'Programmes',
      title: 'Our courses',
      query: {
        source: 'all',
        sort: 'featured',
        limit: 3,
        fields: ['image', 'tag', 'description', 'duration', 'price']
      },
      ctaLabel: 'Explore'
    },
    data: { courses: uptrailCourses.slice(0, 3) }
  },
  'course-catalog': {
    props: { filters: ['search', 'type', 'pricing', 'tag'], pageSize: 12, ctaLabel: 'View course' },
    data: {
      courses: uptrailCourses,
      catalog: {
        query: {},
        page: 1,
        pageCount: 3,
        tags: [
          { slug: 'data', name: 'Data' },
          { slug: 'business', name: 'Business' }
        ],
        types: [
          { value: 'LIVE_CLASS', label: 'Live class' },
          { value: 'SELF_PACED', label: 'Self paced' }
        ],
        action: '/courses'
      }
    }
  },
  'featured-course': {
    props: { label: 'Featured', ctaLabel: 'View course' },
    data: { course: uptrailCourses[1] }
  },
  'course-reviews': { props: { title: 'What learners say', limit: 3 }, data: { reviews: uptrailReviews } },
  'instructor-cards': {
    props: { eyebrow: 'Mentors', title: 'Meet your mentors', limit: 3 },
    data: { instructors: uptrailInstructors }
  },
  'live-stats': {
    props: { metrics: ['learners', 'courses', 'certificates', 'rating'] },
    data: { stats: { learners: 1520, courses: 14, certificates: 840, rating: 4.8 } }
  },
  posts: {
    props: {
      eyebrow: 'Guides',
      title: 'Latest guides',
      query: { source: 'latest', limit: 3, fields: ['cover', 'excerpt', 'readTime'] }
    },
    data: { posts: uptrailPosts }
  },
  'course-hero': { props: { showBreadcrumb: true, showFacts: true } },
  'course-curriculum': { props: { expandFirst: true } },
  'course-pricing': { props: { showDiscount: true } },
  'course-instructor': { props: {} },
  'course-reviews-section': { props: { limit: 3 } },
  'course-chips': { props: { field: 'skills' } },
  'course-info': { props: { section: 'description' } },
  'course-glance': {
    props: { sticky: false, facts: ['type', 'level', 'duration', 'lessons', 'students', 'certificate'] }
  }
};
