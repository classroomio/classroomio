export const KB_SIGNUP_URL = '/signup';
export const KB_DEMO_URL = 'https://cal.com/classroomio/demo';

export type KbFaq = { question: string; answer: string };

export const KB_FAQS: KbFaq[] = [
  {
    question: 'Do I have to move my docs out of Notion or Confluence?',
    answer:
      'No. Connect the workspace and keep writing there. Changes sync into ClassroomIO on a schedule, so your knowledge base, help center and the lessons that cite those pages stay current. Synced pages are read-only in ClassroomIO, so each page is edited in one place. Detach a page to edit it here instead; it then stops syncing.'
  },
  {
    question: 'What happens when a page a lesson cites changes?',
    answer:
      'The page moves to Needs review with the changed blocks highlighted, and every lesson that cites it is marked as written from an earlier version. Someone reviews those lessons and updates them or marks them as still right, and the course teachers are emailed. Nothing is rewritten for you.'
  },
  {
    question: 'Can learners read a page without leaving the lesson?',
    answer:
      'Yes. The pages a lesson cites appear under Go deeper and open in place. Mark one as required reading and the lesson only counts as complete once the learner has read it.'
  },
  {
    question: 'Who can see which pages?',
    answer:
      'Each space is team-only, members-only (anyone signed in to your academy) or public. Ask AI answers only from the pages the person asking is allowed to see, and shows its sources.'
  },
  {
    question: 'Can the help center use its own domain?',
    answer:
      'Not yet. The help center lives on your academy’s site at a path you choose, such as /help, with your academy’s logo and colours.'
  },
  {
    question: 'Is it a help desk like Zendesk or Intercom?',
    answer:
      'No. There is no ticket inbox, live chat or chatbot widget for other sites. You get a knowledge base and a help center on your academy, with Ask AI, connected to your courses.'
  },
  {
    question: 'Can AI agents use the knowledge base?',
    answer:
      'Yes. The public API and the ClassroomIO MCP server let agents search and ask, write pages, cite pages in lessons and create lessons from docs.'
  }
];
