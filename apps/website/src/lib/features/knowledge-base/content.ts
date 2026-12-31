export const KB_SIGNUP_URL = '/signup';
export const KB_DEMO_URL = 'https://cal.com/classroomio/demo';

export type KbFaq = { question: string; answer: string };

export type KbUseWhen = { title: string; pitch: string; photo: string; tags: string[] };

export const KB_USE_WHEN: KbUseWhen[] = [
  {
    title: 'Your docs and courses teach the same thing',
    pitch: 'Write the page once, cite it in every lesson that needs it, and stop keeping two copies in step.',
    photo: '/home/images/hero-team-room.jpg',
    tags: ['Product docs', 'Onboarding courses']
  },
  {
    title: 'You run a help center and an academy',
    pitch: 'Publish public pages as a help center on your academy, so readers can move straight into a course.',
    photo: '/home/images/team-meeting.jpg',
    tags: ['Help center', 'Customer academy']
  },
  {
    title: 'Policies change and training has to keep up',
    pitch: 'Make the policy required reading, and get the lesson flagged the moment the policy is edited.',
    photo: '/home/images/workshop.jpg',
    tags: ['Compliance', 'SOPs']
  },
  {
    title: 'Your writers already live in Notion or Confluence',
    pitch: 'Connect the workspace and keep writing there. Pages sync into ClassroomIO and your courses stay current.',
    photo: '/home/images/team-focus.jpg',
    tags: ['Notion', 'Confluence']
  }
];

export const KB_FAQS: KbFaq[] = [
  {
    question: 'Do I have to move my docs out of Notion or Confluence?',
    answer:
      'No. Connect your workspace and keep writing where you write today. Pages sync one way into ClassroomIO and stay read-only there. Edit in Notion or Confluence opens the source page.'
  },
  {
    question: 'What happens when a page a lesson uses changes?',
    answer:
      'Every lesson that cites the page is flagged for review, with the changed blocks highlighted, and the page shows up in Needs review. A person checks the lesson and updates it or marks it as still right.'
  },
  {
    question: 'Can learners read a page without leaving the lesson?',
    answer:
      'Yes. Pages a lesson cites appear beside it under Go deeper. Mark a page as required and learners read it to the end before they can complete the lesson.'
  },
  {
    question: 'Is it a help desk like Zendesk or Intercom?',
    answer:
      'No. There is no ticket inbox or live chat. You get a knowledge base and a help center on your own brand, with Ask AI, connected to your courses.'
  },
  {
    question: 'Can AI agents use the knowledge base?',
    answer:
      'Yes. The public API and the ClassroomIO MCP server let agents search and ask, write pages, cite pages in lessons and create lessons from docs.'
  }
];
