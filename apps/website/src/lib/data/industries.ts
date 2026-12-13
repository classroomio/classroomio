export interface IndustryStat {
  value: string;
  label: string;
}

export interface IndustryRow {
  title: string;
  uses: string[];
  text: string;
  href: string;
}

export interface Industry {
  slug: string;
  title: string;
  metaTitle: string;
  meta: string;
  bg: { src: string; alt: string; objectPosition?: string };
  stats: IndustryStat[];
  note: string;
  heroLines: string[];
  side: string;
  ia: {
    leftImg: { src: string; alt: string };
    leftText: string;
    statement: string;
    rightLabel: string;
    rightImg: { src: string; alt: string };
  };
  inHead: string;
  rows: IndustryRow[];
}

export interface IndustryCard {
  title: string;
  text: string;
  href: string;
  cta: string;
  featured?: boolean;
  image?: string;
}

export const INDUSTRY_CARDS: IndustryCard[] = [
  {
    title: 'Analytics',
    text: 'See who enrolled, who finished and which questions customers get wrong most often.',
    href: '/analytics',
    cta: 'View product',
    featured: true,
    image: 'https://images.unsplash.com/photo-1576731753569-3e93a228048c?auto=format&fit=crop&w=900&q=72'
  },
  {
    title: 'Integrations',
    text: 'Send course events to your CRM with webhooks, or let Claude build courses over MCP.',
    href: '/integrations',
    cta: 'Explore'
  },
  {
    title: 'Branded academies',
    text: 'Your domain, logo and colors on every page and email.',
    href: '/branded-academies',
    cta: 'See more'
  },
  {
    title: 'AI agents',
    text: 'An AI tutor in every course that answers from your own lessons.',
    href: '/ai-agents',
    cta: 'Explore'
  },
  {
    title: 'Course widgets',
    text: 'Put your course catalog on your website or help center.',
    href: '/plugins',
    cta: 'See more'
  }
];

export const INDUSTRIES: Industry[] = [
  {
    slug: 'education',
    title: 'Education',
    metaTitle: 'LMS for schools and educators with your own academy',
    meta: 'An LMS for schools and educators. Run cohorts, set assignments, grade work and issue certificates on your own academy site.',
    bg: {
      src: 'https://images.unsplash.com/photo-1758270703928-6a8597669abc?auto=format&fit=crop&w=2200&q=72',
      alt: 'A teacher instructing students in a classroom'
    },
    stats: [
      { value: '14', label: 'question types' },
      { value: '12', label: 'lesson languages' }
    ],
    note: 'Run cohorts, set assignments, grade work and issue certificates on a site with your name on it.',
    heroLines: ['Teach online', 'with your own', 'academy'],
    side: 'For schools, bootcamps and trainers',
    ia: {
      leftImg: { src: 'images/team-1.jpg', alt: 'A member of the ClassroomIO team' },
      leftText: 'Talk to us about setting up your academy.',
      statement:
        'Your students see your school\u2019s name and domain. Run each class as a cohort, set and grade work in one place, and sell courses with your own payment link.',
      rightLabel: 'Schools, bootcamps and trainers',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1776982298331-ca6e61e0da40?auto=format&fit=crop&w=700&q=72',
        alt: 'A campus courtyard with a cherry blossom tree'
      }
    },
    inHead: 'How educators use ClassroomIO',
    rows: [
      {
        title: 'Cohorts',
        uses: ['Cohorts', 'Goals', 'Live classes'],
        text: 'Add students, courses and live classes to a cohort. Set a goal like finishing Unit 2 by Friday, and ClassroomIO sends reminders.',
        href: ''
      },
      {
        title: 'Assessment',
        uses: ['14 question types', 'Auto-grading', 'Grading'],
        text: 'Use auto-graded questions for quick checks, and essay, file upload or video answers for deeper work.',
        href: ''
      },
      {
        title: 'Your academy',
        uses: ['Custom domain', 'Branding', 'Paid courses'],
        text: 'Use your own domain, logo and colors. Add a payment link to sell a course.',
        href: ''
      },
      {
        title: 'Class feed',
        uses: ['Newsfeed', 'Comments'],
        text: 'Post updates, pin notices and answer questions in the cohort feed.',
        href: ''
      }
    ]
  },
  {
    slug: 'financial-services',
    title: 'Financial Services',
    metaTitle: 'Financial services compliance training with exportable records',
    meta: 'Financial services compliance training with required courses, due dates and an exportable record of who has completed them.',
    bg: {
      src: 'https://images.unsplash.com/photo-1794295508973-5d4ebe66ce0b?auto=format&fit=crop&w=2200&q=72',
      alt: 'Lit office floors in a tower at night, with people at their desks'
    },
    stats: [
      { value: '12 mo', label: 'renewal cycle' },
      { value: '4', label: 'export formats' }
    ],
    note: 'Assign required courses with due dates and keep a record of every completion.',
    heroLines: ['Compliance training', 'with records', 'you can export'],
    side: 'For banks, insurers and fintechs',
    ia: {
      leftImg: { src: 'images/team-founder.jpg', alt: 'A member of the ClassroomIO team' },
      leftText: 'Talk to us about single sign-on and access rules.',
      statement:
        'When someone asks who finished anti-money laundering training, you should be able to answer in a minute. Required courses track every person, and the report exports to CSV, Excel, PDF or HTML.',
      rightLabel: 'Banks, insurers and fintechs',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1643391448961-621e0b1bc5b1?auto=format&fit=crop&w=700&q=72',
        alt: 'A glass office building at dusk'
      }
    },
    inHead: 'How finance teams use ClassroomIO',
    rows: [
      {
        title: 'Required courses',
        uses: ['Due dates', 'Yearly renewal', 'Waivers'],
        text: 'Track who is compliant, expiring soon or non-compliant. Each cycle renews every 12 months, and you can waive someone who is exempt.',
        href: ''
      },
      {
        title: 'Reporting',
        uses: ['Compliance report', 'CSV and Excel', 'PDF'],
        text: 'Filter the compliance report by status and export it. Course reports also export to CSV, Excel, PDF or HTML.',
        href: ''
      },
      {
        title: 'Access',
        uses: ['Single sign-on', 'Internal enrollment', 'Admin roles'],
        text: 'Use single sign-on, turn off password sign-in and keep enrollment internal, so only your staff can see the courses.',
        href: ''
      },
      {
        title: 'Questions',
        uses: ['AI tutor'],
        text: 'Staff ask the AI tutor about a lesson and get an answer from your own material.',
        href: ''
      }
    ]
  },
  {
    slug: 'healthcare',
    title: 'Healthcare',
    metaTitle: 'Healthcare staff training that fits around shifts',
    meta: 'Healthcare staff training in short lessons staff can finish between patients, with a record of who is up to date.',
    bg: {
      src: 'https://images.unsplash.com/photo-1516841273335-e39b37888115?auto=format&fit=crop&w=2200&q=72',
      alt: 'A clinical team walking down a hospital corridor'
    },
    stats: [
      { value: '12 mo', label: 'renewal cycle' },
      { value: '8', label: 'compliance statuses' }
    ],
    note: 'Short lessons staff can finish between patients, and a record of who is up to date.',
    heroLines: ['Clinical training', 'that fits', 'around shifts'],
    side: 'For hospitals and clinics',
    ia: {
      leftImg: { src: 'images/team-customisable.jpg', alt: 'ClassroomIO team members at a table' },
      leftText: 'Talk to us about rolling out to more wards.',
      statement:
        'Nurses and carers learn between patients, often on a phone. Keep lessons short, ask for proof of the skill when it matters, and see who is up to date.',
      rightLabel: 'Hospitals and clinics',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1764885517847-79d62138cc58?auto=format&fit=crop&w=700&q=72',
        alt: 'A modern hospital building'
      }
    },
    inHead: 'How healthcare teams use ClassroomIO',
    rows: [
      {
        title: 'Mandatory training',
        uses: ['Due dates', 'Yearly renewal', 'Compliance report'],
        text: 'Set due dates on mandatory courses. They renew yearly, and the compliance report shows who is compliant, expiring soon or non-compliant.',
        href: ''
      },
      {
        title: 'Skills',
        uses: ['Video answers', 'File upload', 'Feedback'],
        text: 'Add an exercise with questions, file uploads or a short video answer. Educators review the work and leave feedback.',
        href: ''
      },
      {
        title: 'Certificates',
        uses: ['Certificates', 'Signatories'],
        text: 'Issue a certificate when someone finishes a course, with your logo, colors and up to two signatories.',
        href: ''
      },
      {
        title: 'Protocol updates',
        uses: ['Cohort feed', 'Course analytics'],
        text: 'Share a new protocol with a cohort and see who has finished the lesson.',
        href: ''
      }
    ]
  },
  {
    slug: 'it-services',
    title: 'IT and Tech Services',
    metaTitle: 'Client and engineer training for IT services in one academy',
    meta: 'Train client teams and certify your own engineers in one academy. Each client gets its own cohort and courses.',
    bg: {
      src: 'https://images.unsplash.com/photo-1674483699209-25fb6d962119?auto=format&fit=crop&w=2200&q=72',
      alt: 'An engineer working at several monitors, seen from behind'
    },
    stats: [
      { value: '14', label: 'question types' },
      { value: '12 mo', label: 'renewal cycle' }
    ],
    note: 'Onboard client teams and certify your own engineers. Each client gets its own cohort and courses.',
    heroLines: ['Train clients', 'and engineers', 'in one academy'],
    side: 'For MSPs and consultancies',
    ia: {
      leftImg: { src: 'images/team-dev-meeting.jpg', alt: 'ClassroomIO engineers in a meeting' },
      leftText: 'Talk to us about connecting your PSA or CRM.',
      statement:
        'Every client rollout looks a bit different. Give each client a cohort with its own courses and live sessions, and keep your engineers certified in the same place.',
      rightLabel: 'MSPs and consultancies',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1682559736721-c2e77ff4c650?auto=format&fit=crop&w=700&q=72',
        alt: 'Network cables connected to a server rack'
      }
    },
    inHead: 'How IT teams use ClassroomIO',
    rows: [
      {
        title: 'Client training',
        uses: ['Cohorts', 'Live sessions', 'Attendance'],
        text: 'Give each client\u2019s users their own cohort with courses, live sessions and goals. Cohort analytics shows how each client is doing.',
        href: ''
      },
      {
        title: 'Certification',
        uses: ['Auto-graded quizzes', 'Pass marks', 'Yearly renewal'],
        text: 'Build assessments with auto-graded questions and a pass mark. Make it a compliance course so engineers retake it every year.',
        href: ''
      },
      {
        title: 'Automation',
        uses: ['Webhooks', 'REST API'],
        text: 'Send completions and certificates to your PSA or CRM with webhooks and the REST API.',
        href: ''
      },
      {
        title: 'AI assistants',
        uses: ['MCP', 'Claude', 'Cursor'],
        text: 'Let Claude, ChatGPT or Cursor create courses, add quizzes and invite learners for you over MCP.',
        href: ''
      }
    ]
  },
  {
    slug: 'manufacturing',
    title: 'Manufacturing',
    metaTitle: 'Manufacturing safety training that fits every shift',
    meta: 'Manufacturing safety training in short lessons operators finish on a break, with a clear record of who is up to date.',
    bg: {
      src: 'https://images.unsplash.com/photo-1689752814484-5f46c5aafbb1?auto=format&fit=crop&w=2200&q=72',
      alt: 'A worker walking through a long factory hall'
    },
    stats: [
      { value: '12', label: 'lesson languages' },
      { value: '12 mo', label: 'renewal cycle' }
    ],
    note: 'Short lessons operators can finish on a break, and a clear record of who is up to date.',
    heroLines: ['Safety training', 'that fits', 'every shift'],
    side: 'For plants, warehouses and field teams',
    ia: {
      leftImg: { src: 'images/team-dev.jpg', alt: 'A member of the ClassroomIO team' },
      leftText: 'Talk to us about rolling out to more than one site.',
      statement:
        'Operators don\u2019t get an hour at a desk. Give them five-minute lessons on a phone, ask for a photo of the finished task, and see who is up to date.',
      rightLabel: 'Plants and field teams',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1717386255773-1e3037c81788?auto=format&fit=crop&w=700&q=72',
        alt: 'A large machine inside a clean factory hall'
      }
    },
    inHead: 'How plants use ClassroomIO',
    rows: [
      {
        title: 'Required training',
        uses: ['Due dates', 'Yearly renewal', 'Compliance report'],
        text: 'Give required courses a due date. Training renews every 12 months, and the compliance report shows who is compliant, expiring soon or non-compliant.',
        href: ''
      },
      {
        title: 'Proof of skill',
        uses: ['Video answers', 'File upload', 'Grading'],
        text: 'Ask operators to upload a photo or a short video of the task. A supervisor reviews it and grades it in the same place.',
        href: ''
      },
      {
        title: 'Languages',
        uses: ['Lesson translation', 'Profile language'],
        text: 'Translate lessons into 12 languages, including French, Spanish, Portuguese and Hindi. Learners see lessons in the language set in their profile.',
        href: ''
      },
      {
        title: 'Shift updates',
        uses: ['Cohort feed', 'Announcements', 'Comments'],
        text: 'Post a notice to a cohort feed so day and night crews see the same thing.',
        href: ''
      }
    ]
  },
  {
    slug: 'public-sector',
    title: 'Public Sector',
    metaTitle: 'Public sector compliance training with records for every team',
    meta: 'Public sector compliance training across departments. See who has finished it and export the records when an auditor asks.',
    bg: {
      src: 'https://images.unsplash.com/photo-1791106702115-2047f1b42ab2?auto=format&fit=crop&w=2200&q=72',
      alt: 'A state legislative chamber with wooden desks'
    },
    stats: [
      { value: '8', label: 'compliance statuses' },
      { value: '4', label: 'export formats' }
    ],
    note: 'Run policy training across departments, see who has finished it and export the records when an auditor asks.',
    heroLines: ['Required training', 'with records', 'for every team'],
    side: 'For agencies and councils',
    ia: {
      leftImg: { src: 'images/team-mission.jpg', alt: 'Two people from the ClassroomIO team talking' },
      leftText: 'Talk to us about rolling out across departments.',
      statement:
        'Assign the policy course, set a date, and see who has finished it in each team. Put each department in its own cohort, and you don\u2019t have to chase spreadsheets.',
      rightLabel: 'Agencies and councils',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1494476105528-620b211f568d?auto=format&fit=crop&w=700&q=72',
        alt: 'Inside a bright public building'
      }
    },
    inHead: 'How public teams use ClassroomIO',
    rows: [
      {
        title: 'Compliance',
        uses: ['Compliance status', 'Waivers', 'Exports'],
        text: 'Every required course shows who is compliant, expiring soon, in progress or not started. Filter by status and export the list.',
        href: ''
      },
      {
        title: 'Access',
        uses: ['Single sign-on', 'Sign-up controls', 'Roles'],
        text: 'Connect single sign-on through Okta, Google Workspace or Auth0. You can turn off password sign-in and limit who can join.',
        href: ''
      },
      {
        title: 'Rollout',
        uses: ['CSV import', 'Cohorts', 'Goal reminders'],
        text: 'Import staff from a CSV file, put each team in a cohort and set a goal with a deadline. People get reminders before the date.',
        href: ''
      },
      {
        title: 'Policy updates',
        uses: ['Cohort feed', 'Comments'],
        text: 'Post a notice to a cohort and keep everyone\u2019s questions in one feed.',
        href: ''
      }
    ]
  },
  {
    slug: 'retail',
    title: 'Retail',
    metaTitle: 'Retail staff training that gets new hires ready in week one',
    meta: 'Retail staff training in short product and service lessons that new hires can finish between shifts.',
    bg: {
      src: 'https://images.unsplash.com/photo-1584957109774-c9b6d1ba9d4b?auto=format&fit=crop&w=2200&q=72',
      alt: 'A store worker checking stock on a shelf'
    },
    stats: [
      { value: '12', label: 'lesson languages' },
      { value: '14', label: 'question types' }
    ],
    note: 'Short product and service lessons people can finish between shifts.',
    heroLines: ['Get new store', 'staff ready', 'in week one'],
    side: 'For stores, franchises and service teams',
    ia: {
      leftImg: { src: 'images/team-focus-smile.jpg', alt: 'A member of the ClassroomIO team' },
      leftText: 'Talk to us about training staff across many stores.',
      statement:
        'New hires learn the register, the returns policy and new products in their first week. Give each store a cohort, and managers see who has finished and who needs a nudge.',
      rightLabel: 'Stores and franchises',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1696208732970-5744331c9fdf?auto=format&fit=crop&w=700&q=72',
        alt: 'Escalators under a glass roof in a shopping mall'
      }
    },
    inHead: 'How stores use ClassroomIO',
    rows: [
      {
        title: 'First-week plan',
        uses: ['Cohorts', 'Goals', 'Reminders'],
        text: 'Put new hires in a cohort with a goal to finish by day five. Managers can see progress and remind anyone who is behind.',
        href: ''
      },
      {
        title: 'Product knowledge',
        uses: ['AI lesson drafts', 'Video lessons', 'Quizzes'],
        text: 'Turn a product sheet into a short lesson and quiz with the AI assistant. Add a video from YouTube or Vimeo.',
        href: ''
      },
      {
        title: 'Recognition',
        uses: ['Certificates', 'Pass marks', 'Signatories'],
        text: 'Issue a certificate with your logo and a manager\u2019s signature when someone passes.',
        href: ''
      },
      {
        title: 'Store news',
        uses: ['Announcements', 'Cohort feed'],
        text: 'Post new products to each store\u2019s cohort feed with a short video.',
        href: ''
      }
    ]
  },
  {
    slug: 'software',
    title: 'Software',
    metaTitle: 'SaaS customer training that helps users learn your product faster',
    meta: 'Customer training for software companies. Onboarding courses, product guides and certifications in an academy with your name.',
    bg: {
      src: 'images/ind-software-building.jpg',
      alt: 'A modern glass office building at sunset',
      objectPosition: '62% 50%'
    },
    stats: [
      { value: '12', label: 'lesson languages' },
      { value: '14', label: 'question types' }
    ],
    note: 'Onboarding courses, product guides and certifications in an academy with your name on it.',
    heroLines: ['Help customers', 'learn your', 'product faster'],
    side: 'For SaaS and product teams',
    ia: {
      leftImg: { src: 'images/team-laptop-talk.jpg', alt: 'Two people from the ClassroomIO team at a laptop' },
      leftText: 'Our team can help you plan your first course.',
      statement:
        'Your docs explain how a feature works. A course takes a new customer from sign-up to using the product, one step at a time, and shows you where people get stuck.',
      rightLabel: 'SaaS and product teams',
      rightImg: {
        src: 'https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=700&q=72',
        alt: 'A product team working together at laptops'
      }
    },
    inHead: 'How software teams use ClassroomIO',
    rows: [
      {
        title: 'Onboarding',
        uses: ['AI course drafts', 'Quizzes', 'Course templates'],
        text: 'Turn your setup guide into a short course. Upload a PDF, Word file or slide deck and the AI drafts lessons and a quiz for you to edit.',
        href: ''
      },
      {
        title: 'Sign-in from your app',
        uses: ['Token sign-in', 'Custom domain', 'Branding'],
        text: 'Token sign-in opens the academy from inside your product. Your logo, colors and domain are on every page.',
        href: ''
      },
      {
        title: 'Certification',
        uses: ['Pass marks', 'Certificates', 'Course analytics'],
        text: 'Set a pass mark and issue a certificate with your design and signatures. The course report shows who has passed.',
        href: ''
      },
      {
        title: 'Product updates',
        uses: ['Course templates', 'Template sync', 'Announcements'],
        text: 'Build courses from a template. When the product changes, update the template and pull the changes into each course.',
        href: ''
      }
    ]
  }
];

export const INDUSTRY_SLUGS = INDUSTRIES.map((i) => i.slug) as const;
export type IndustrySlug = (typeof INDUSTRY_SLUGS)[number];

export function getIndustry(slug: string): Industry | undefined {
  return INDUSTRIES.find((i) => i.slug === slug);
}
