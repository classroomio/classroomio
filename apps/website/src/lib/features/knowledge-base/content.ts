export type KbAudience = 'team' | 'members' | 'public';

export type KbFaq = { question: string; answer: string };

export type KbComparisonRow = {
  capability: string;
  typical: 'yes' | 'no' | 'partial';
  classroomio: 'yes' | 'no' | 'partial' | 'soon';
  note: string;
};

export type KbUseCase = { title: string; audience: string; description: string; spaces: string[] };

export const KB_SIGNUP_URL = '/signup';
export const KB_DEMO_URL = 'https://cal.com/classroomio/demo';

export const KB_DIFFERENTIATORS = [
  {
    key: 'drift',
    title: 'Docs change, lessons follow',
    description:
      'When a cited page changes, even one synced from Notion or Confluence, the lessons built on it are flagged for review, with the changed blocks highlighted.'
  },
  {
    key: 'convert',
    title: 'One click from a doc to a lesson',
    description:
      'Create a lesson from any page and it keeps a citation back to that page, or split a long page into the sections and lessons of a new course.'
  },
  {
    key: 'audiences',
    title: 'One knowledge base, three audiences',
    description:
      'Spaces can be team-only, members-only for people signed in to your academy, or public as your help center. One tree, one set of permissions.'
  },
  {
    key: 'funnel',
    title: 'From help article to course',
    description:
      'Help articles can show a "Learn this in a course" card, so a reader who came for one answer can enroll in the full course.'
  },
  {
    key: 'ask',
    title: 'Ask AI that knows who is asking',
    description: 'Answers come only from pages the reader is allowed to see, with sources listed under every answer.'
  },
  {
    key: 'editor',
    title: 'The same editor as your lessons',
    description:
      'Pages use the lesson block editor: video, embeds, callouts and tables. Content moves between docs and courses without reformatting.'
  },
  {
    key: 'brand',
    title: 'One brand, one site',
    description:
      'The help center sits inside your academy, with your theme, hero, cards and search. Readers never bounce between a docs tool and an LMS.'
  },
  {
    key: 'trust',
    title: 'Pages people can trust',
    description:
      'Page owners, verification with an expiry date, a Needs review queue, version history and "Was this helpful?" feedback.'
  },
  {
    key: 'sources',
    title: 'Bring Notion and Confluence',
    description:
      'Sync pages from the tools your writers already use. The academy and help center stay current as they edit.'
  },
  {
    key: 'agents',
    title: 'Built for AI agents',
    description:
      'The public API and MCP server let agents search and ask, write pages, cite pages in lessons and create lessons from docs.'
  },
  {
    key: 'notes',
    title: 'Learner notes become pages',
    description:
      'Notes a learner takes beside a lesson are saved as private pages in their own "My notes", linked to that lesson.'
  }
] as const;

export type KbDifferentiatorKey = (typeof KB_DIFFERENTIATORS)[number]['key'];

export function getDifferentiator(key: KbDifferentiatorKey) {
  return KB_DIFFERENTIATORS.find((item) => item.key === key)!;
}

export const KB_COMING_SOON = [
  {
    title: 'Required reading',
    description:
      'Make a page required before a lesson counts as complete, so policy and safety docs are read and tracked.'
  },
  {
    title: 'Richer citations for learners',
    description:
      'Learners will see the pages a lesson is built on as previews they can read without leaving the lesson.'
  }
];

export const KB_GAPS = [
  {
    title: 'No support inbox',
    description: 'There is no ticketing, shared inbox or live chat. Keep your help desk for conversations.'
  },
  {
    title: 'No chatbot widget for other sites',
    description: 'Ask AI lives in your help center, the team app, the API and MCP, not as an embed on other websites.'
  },
  {
    title: 'No automatic rewrites',
    description: 'Drift alerts show what changed and which lessons to check. A person still updates the lesson.'
  },
  {
    title: 'No separate help-center domain yet',
    description: 'The help center runs on your academy domain under a path, such as /help.'
  }
];

export const KB_COMPARISON: KbComparisonRow[] = [
  {
    capability: 'Searchable help center on your brand',
    typical: 'yes',
    classroomio: 'yes',
    note: 'Both give customers a themed place to search for answers.'
  },
  {
    capability: 'AI answers with sources',
    typical: 'partial',
    classroomio: 'yes',
    note: 'ClassroomIO answers only from pages the reader may see: public, members or team.'
  },
  {
    capability: 'Internal, learner-only and public pages in one tree',
    typical: 'partial',
    classroomio: 'yes',
    note: 'Spaces can be team-only, members-only or public, with one set of permissions.'
  },
  {
    capability: 'Courses, quizzes and certificates',
    typical: 'no',
    classroomio: 'yes',
    note: 'The knowledge base lives inside a full academy, so docs and training share one home.'
  },
  {
    capability: 'Lessons flagged when a source page changes',
    typical: 'no',
    classroomio: 'yes',
    note: 'Flagged lessons show the changed blocks and land in the Needs review queue.'
  },
  {
    capability: 'Turn a page into a lesson or course',
    typical: 'no',
    classroomio: 'yes',
    note: 'The new lesson keeps a citation back to its source page.'
  },
  {
    capability: '"Learn this in a course" cards on articles',
    typical: 'no',
    classroomio: 'yes',
    note: 'Readers who came for one answer can enroll in the full course.'
  },
  {
    capability: 'Page owners, verification and review queue',
    typical: 'partial',
    classroomio: 'yes',
    note: 'Verification expires, and expired or drifted pages land in Needs review.'
  },
  {
    capability: 'Notion and Confluence sync',
    typical: 'partial',
    classroomio: 'yes',
    note: 'Writers keep their tools; synced pages trigger drift alerts like any other page.'
  },
  {
    capability: 'Public API and MCP server for agents',
    typical: 'partial',
    classroomio: 'yes',
    note: 'Agents can search, ask, write pages and cite them in lessons.'
  },
  {
    capability: 'Support inbox, ticketing and live chat',
    typical: 'yes',
    classroomio: 'no',
    note: 'Not something we build. Keep your help desk for conversations.'
  },
  {
    capability: 'Chatbot widget you embed on other sites',
    typical: 'yes',
    classroomio: 'no',
    note: 'Ask AI lives in your help center, the team app, the API and MCP.'
  },
  {
    capability: 'Separate custom domain for the help center',
    typical: 'yes',
    classroomio: 'no',
    note: 'The help center uses your academy domain and a path, such as /help.'
  },
  {
    capability: 'Required reading before a lesson is complete',
    typical: 'no',
    classroomio: 'soon',
    note: 'Being designed now.'
  }
];

export const KB_USE_CASES: KbUseCase[] = [
  {
    title: 'SaaS customer academy',
    audience: 'Customer education and support teams',
    description:
      'Run the help center and the onboarding courses from one place. When a feature changes, the lessons that teach it are flagged.',
    spaces: ['Help center', 'Admin training', 'Release notes']
  },
  {
    title: 'Training companies',
    audience: 'Course creators and training providers',
    description:
      'Give your learners a members-only handbook they see once signed in, and keep a public FAQ for everyone else.',
    spaces: ['Student handbook', 'Public FAQ', 'Instructor playbook']
  },
  {
    title: 'Certification programs',
    audience: 'Partner and certification teams',
    description:
      'Keep the reference docs certified partners rely on next to the courses that certify them, and update both together.',
    spaces: ['Partner docs', 'Exam guides', 'Implementation playbook']
  },
  {
    title: 'Franchises and field teams',
    audience: 'Operations and enablement teams',
    description:
      'Write SOPs once in a team-only space, turn the important ones into short lessons, and know which lessons to check when an SOP changes.',
    spaces: ['SOPs', 'Safety basics', 'Store onboarding']
  },
  {
    title: 'Compliance training',
    audience: 'HR, risk and compliance teams',
    description:
      'Policies live as verified pages with owners and expiry dates, and the training built from them is flagged when a policy is edited.',
    spaces: ['Policies', 'Code of conduct', 'Incident runbooks']
  }
];

export const KB_FAQS: KbFaq[] = [
  {
    question: 'Is this a help desk like Zendesk or Intercom?',
    answer:
      'No. There is no support inbox, ticketing or live chat. ClassroomIO gives you the knowledge base and help center, connected to your courses. Many teams keep their help desk for conversations and link to the help center for answers.'
  },
  {
    question: 'Do I have to move my docs out of Notion or Confluence?',
    answer:
      'No. You can sync pages from Notion and Confluence so writers keep their current tools. Synced pages appear in your knowledge base, help center and Ask AI, and changes to them flag the lessons that cite them.'
  },
  {
    question: 'What happens when a page that a lesson uses changes?',
    answer:
      'The lessons that cite the page are flagged for review and the changed blocks are highlighted. A person reviews the lesson and either updates it or marks it as still correct, and the course teachers get an email when the lessons are confirmed.'
  },
  {
    question: 'Can I keep some pages private?',
    answer:
      'Yes. Each space is team-only, members-only for people signed in to your academy, or public. Internal SOPs, a student handbook and the public help center can live in one knowledge base with different readers.'
  },
  {
    question: 'Does Ask AI ever show private pages to the public?',
    answer:
      'No. Ask AI answers only from the pages the reader is allowed to see, and lists the pages it used. It uses the same AI credits as the course AI tutor.'
  },
  {
    question: 'Can my help center have its own domain?',
    answer:
      'Not yet. The help center runs on your academy domain under a path, such as /help, with your academy theme and branding.'
  },
  {
    question: 'Can AI agents work with the knowledge base?',
    answer:
      'Yes. The public API and the ClassroomIO MCP server let agents search and ask, create and update pages, cite pages in lessons and create lessons from pages.'
  }
];
