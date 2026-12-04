export type SitePage = { path: string; title: string; description: string };

export const STATIC_SITE_PAGES: SitePage[] = [
  {
    path: '/',
    title: 'ClassroomIO home',
    description:
      'ClassroomIO is a customer education platform that helps companies create, manage and deliver the courses that teach customers how to use their product.'
  },
  {
    path: '/pricing',
    title: 'Pricing',
    description:
      'Plans and prices for ClassroomIO, the open source customer education platform: Starter, Growth, Scale and Enterprise, plus self-hosted licences.'
  },
  {
    path: '/teach',
    title: 'Teach on ClassroomIO',
    description: 'Make side income teaching what you love: launch your own course and academy on ClassroomIO.'
  },
  {
    path: '/customer-education',
    title: 'Customer academy software for SaaS',
    description:
      'Launch a branded academy for onboarding, feature adoption, admin training, and certification under your own domain, with an AI tutor in every lesson.'
  },
  {
    path: '/customer-education/vs-help-docs',
    title: 'Customer academy vs help docs',
    description:
      'Why a customer academy outperforms help docs for onboarding, certification, and adoption, compared with Intercom Articles, Zendesk Guide, and Confluence.'
  },
  {
    path: '/customer-academy-roi-calculator',
    title: 'Customer academy ROI calculator',
    description:
      'Estimate what a customer academy could save in support tickets, using your own ticket volume, cost per ticket, and academy cost.'
  },
  {
    path: '/partner-training',
    title: 'Partner training',
    description:
      'Run a partner academy alongside your customer one: separate brand and domain, same account. Certify resellers, agencies, and integrators.'
  },
  {
    path: '/compliance-training',
    title: 'Compliance training',
    description:
      'Turn policies and SOPs into certified training with renewals, grace periods, and audit evidence, and track who is falling behind.'
  },
  {
    path: '/docs-vs-company-academy',
    title: 'Docs vs company academy',
    description:
      'When a company needs documentation, when it needs an academy, and how both work together for onboarding, enablement, and certification.'
  },
  {
    path: '/automation',
    title: 'API, webhooks and MCP server',
    description:
      'Automate course authoring and learner provisioning with the ClassroomIO REST API, webhooks, and MCP server. Open source and self-hostable.'
  },
  {
    path: '/mcp-recipes',
    title: 'MCP recipes',
    description:
      'Ready-to-run prompts for the ClassroomIO MCP server: generate courses, refresh content, tag launches, and more from any MCP client.'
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
      'Why ClassroomIO exists: to end manual training and manual credentialing, so location and resources are never a barrier to high-quality education.'
  },
  {
    path: '/ai-agents',
    title: 'AI agents',
    description:
      'Connect Claude, Cursor, Codex or any MCP client to ClassroomIO and run your academy in plain English, inside the permissions you approve.'
  },
  {
    path: '/analytics',
    title: 'Analytics',
    description:
      'Marketing, cohort and course analytics: see who finds your courses, who is falling behind and where learners stop.'
  },
  {
    path: '/branded-academies',
    title: 'Branded academies',
    description:
      'Give your learners an academy with your logo, colours, web address and sign-in. Learners only ever see your brand.'
  },
  {
    path: '/integrations',
    title: 'Integrations',
    description:
      'Connect ClassroomIO to your tools with webhooks, the REST API, MCP for AI assistants and single sign-on.'
  },
  {
    path: '/plugins',
    title: 'Plugins',
    description: 'Course widgets put your ClassroomIO courses on your website, blog or help center with one embed code.'
  },
  {
    path: '/cohort-training',
    title: 'Cohort training',
    description:
      'Start a class together, set weekly goals and run live sessions. Follow each cohort as it goes, in an academy with your brand on it.'
  },
  {
    path: '/certification-programs',
    title: 'Certification programs',
    description:
      'Run exams with a pass mark and give a certificate to everyone who passes. Let them share it and come back to renew.'
  },
  {
    path: '/customers',
    title: 'Customer stories',
    description:
      'How training businesses, software companies and educators teach with ClassroomIO, the open source customer education platform.'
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

export const NON_INDEXED_ROUTES = ['/early-adopter/thanks'];
