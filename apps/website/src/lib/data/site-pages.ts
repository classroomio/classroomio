export type SitePage = { path: string; title: string; description: string };

export const STATIC_SITE_PAGES: SitePage[] = [
  {
    path: '/',
    title: 'ClassroomIO home',
    description:
      'ClassroomIO is an AI-native customer education platform. Build training once, enroll customers and sync progress to your CRM.'
  },
  {
    path: '/pricing',
    title: 'Pricing',
    description:
      'Plans for ClassroomIO, the open source customer education platform, from Starter to Enterprise, plus self-hosted licences.'
  },
  {
    path: '/teach',
    title: 'Teach on ClassroomIO',
    description: 'Make side income teaching what you love. Launch your own course and academy on ClassroomIO.'
  },
  {
    path: '/customer-education',
    title: 'Customer academy for onboarding and product adoption',
    description:
      'A customer academy for onboarding, product adoption, admin training and certification, on your own domain with an AI tutor.'
  },
  {
    path: '/customer-education/vs-help-docs',
    title: 'Customer academy vs help docs (Intercom, Zendesk, Confluence)',
    description:
      'Why a customer academy beats help docs for onboarding and certification, compared with Intercom, Zendesk and Confluence.'
  },
  {
    path: '/customer-academy-roi-calculator',
    title: 'Customer academy ROI calculator',
    description:
      'Estimate what a customer academy could save in support tickets from your ticket volume, cost per ticket and academy cost.'
  },
  {
    path: '/partner-training',
    title: 'Partner training platform to certify resellers before they sell',
    description:
      'A partner training platform to certify resellers, agencies and integrators before they sell, and see who is certified.'
  },
  {
    path: '/compliance-training',
    title: 'Compliance training',
    description:
      'Turn policies and SOPs into certified training with renewals, grace periods and audit evidence. See who is falling behind.'
  },
  {
    path: '/knowledge-base',
    title: 'Knowledge base software connected to your courses',
    description:
      'A knowledge base and help center that live beside your courses. Lessons cite pages and are flagged when a page changes.'
  },
  {
    path: '/docs-vs-company-academy',
    title: 'Docs vs company academy',
    description:
      'When a company needs docs, when it needs an academy, and how both work together for onboarding, enablement and certification.'
  },
  {
    path: '/automation',
    title: 'Open source LMS API, Webhooks, Zapier, and MCP server',
    description:
      'Automate with the ClassroomIO REST API, webhooks, Zapier (Cloud) and MCP server. Open source and self-hostable.'
  },
  {
    path: '/mcp-recipes',
    title: 'MCP recipes for ClassroomIO | Build courses with your agent',
    description:
      'Ready-to-run prompts for the ClassroomIO MCP server that generate courses, refresh content and tag launches from any client.'
  },
  {
    path: '/public-courses',
    title: 'Public courses',
    description:
      'Publish public courses on your own branded page, with built-in quizzes, lesson callouts, and optional custom domains.'
  },
  {
    path: '/about',
    title: 'About ClassroomIO',
    description:
      'ClassroomIO exists to end manual training and credentialing, so location and resources never limit good education.'
  },
  {
    path: '/ai-agents',
    title: 'AI agents and MCP server for customer training',
    description:
      'Run customer training with AI agents. Connect Claude, Cursor, Codex or any MCP client to build and update courses.'
  },
  {
    path: '/analytics',
    title: 'Customer training analytics for courses, cohorts and marketing',
    description:
      'Customer training analytics that show who finds your courses, who is falling behind and where learners stop.'
  },
  {
    path: '/branded-academies',
    title: 'Branded customer academy with your logo and domain',
    description:
      'A branded customer academy with your logo, colours, web address and sign-in page, so learners see your brand first.'
  },
  {
    path: '/integrations',
    title: 'LMS integrations that sync customer training to your CRM',
    description:
      'Sync customer training to your CRM with webhooks and Zapier, connect AI tools over MCP and add single sign-on on Enterprise.'
  },
  {
    path: '/plugins',
    title: 'Plugins and add-ons to extend your customer academy',
    description:
      'Extend your ClassroomIO academy with plugins that add new features and connect the tools your organisation already uses.'
  },
  {
    path: '/cohort-training',
    title: 'Cohort-based training platform with goals and live classes',
    description:
      "Cohort-based training with shared goals, deadlines and live classes. Follow each cohort's progress in your branded academy."
  },
  {
    path: '/certification-programs',
    title: 'Certification software that turns training into credentials',
    description:
      'Certification software with exams, pass marks and verifiable certificates with QR codes, expiry dates and revocation.'
  },
  {
    path: '/customers',
    title: 'Customer stories',
    description:
      'How training businesses, SaaS companies and educators teach with ClassroomIO, the open source customer education platform.'
  },
  {
    path: '/customers/sensorhubb',
    title: 'SensorHubb customer story',
    description:
      'How SensorHubb built its customer training on ClassroomIO, the open source customer education platform.'
  },
  {
    path: '/customers/arfeen-khan',
    title: 'Incredible You customer story',
    description: 'How Incredible You is building a more flexible coaching and certification platform with ClassroomIO.'
  },
  {
    path: '/customers/quickeasy',
    title: 'QuickEasy Business Systems customer story',
    description:
      'How QuickEasy Business Systems trains its clients with ClassroomIO, the open source customer education platform.'
  },
  {
    path: '/customers/dblocked',
    title: 'dBlocked customer story',
    description:
      'How dBlocked bootstrapped its Web3 program on ClassroomIO, the open source customer education platform.'
  },
  {
    path: '/customers/dr-ozzy',
    title: 'Dr Ozzy customer story',
    description:
      'How Dr Ozzy keeps the focus on learning with ClassroomIO, the open source customer education platform.'
  },
  {
    path: '/blog',
    title: 'Blog',
    description: 'Guides, product updates and stories about customer education from the ClassroomIO team.'
  },
  {
    path: '/changelog',
    title: 'Changelog',
    description: 'Every new feature, improvement, and fix shipped to ClassroomIO, published weekly, newest first.'
  },
  {
    path: '/oss-friends',
    title: 'Open source friends',
    description: 'Open source projects the ClassroomIO team recommends and builds alongside.'
  }
];

export const NON_INDEXED_ROUTES = ['/early-adopter/thanks', '/knowledge-base/b', '/knowledge-base/c'];
