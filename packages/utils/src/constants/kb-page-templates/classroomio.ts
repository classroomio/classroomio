import {
  bulletList,
  callout,
  checklist,
  divider,
  heading,
  link,
  page,
  paragraph,
  table,
  tableOfContents
} from './html';
import type { ClassroomioTemplateId } from './ids';
import type { KbBuiltInTemplateDefinition } from './types';

const API_DOCS_URL = 'https://classroomio.com/docs/api';
const MCP_DOCS_URL = 'https://classroomio.com/docs/developers/mcp';

function differentiator(number: number, title: string, body: string, example: string) {
  return page(heading(3, `${number}. ${title}`), paragraph(body), paragraph(`<strong>Example:</strong> ${example}`));
}

export const CLASSROOMIO_TEMPLATES: KbBuiltInTemplateDefinition<ClassroomioTemplateId>[] = [
  {
    id: 'why_classroomio_kb',
    category: 'classroomio',
    title: 'Why use the ClassroomIO Knowledge Base',
    icon: '💡',
    coverPhotoId: '1522202176988-66273c2fd55f',
    description:
      'What makes this Knowledge Base different from a typical help center, when it fits best, and how to start.',
    html: page(
      paragraph(
        '<strong>This is not another help desk.</strong> Your Knowledge Base and your academy live in one place, so what people read and what they learn stay connected. Internal guides, a student handbook and your public help center share one editor, one set of permissions and one brand.'
      ),
      callout(
        'tip',
        'We added this page to get you started. Edit it, move it into another space, or delete it. Once it is gone it will not come back.'
      ),
      tableOfContents(),
      heading(2, 'When it is the best fit'),
      paragraph(
        'Choose the ClassroomIO Knowledge Base when you teach people <em>and</em> need to document things for them. It works best for:'
      ),
      bulletList([
        '<strong>SaaS customer academies</strong> that pair product courses with a public help center.',
        '<strong>Training companies and certification programs</strong> whose courses are built on reference material.',
        '<strong>Franchises and field teams</strong> that run on standard operating procedures.',
        '<strong>Compliance and employee training</strong>, where policy pages and the courses that teach them must agree.'
      ]),
      heading(2, 'How it compares'),
      table(
        ['', 'Typical help center or wiki', 'ClassroomIO Knowledge Base'],
        [
          ['Courses', 'A separate LMS, linked by hand', 'Lessons are written from pages and cite them'],
          [
            'When a doc changes',
            'Training quietly goes out of date',
            'Lessons that cite the page are flagged for review'
          ],
          ['Audiences', 'One tool per audience', 'Team, members and public spaces in one tree'],
          ['AI answers', 'Often answer from everything', 'Answer only from pages the reader may see, with sources'],
          ['Editor', 'Docs and lessons use different editors', 'The same block editor as lessons'],
          ['Brand', 'A different domain and theme', 'Your academy site, theme and sign-in'],
          ['Agents', 'Read-only search, if any', 'Public API and MCP can search, write, cite and create lessons']
        ]
      ),
      heading(2, 'What you get'),
      differentiator(
        1,
        'Lessons cite Knowledge Base pages',
        'A tutor can cite the pages a lesson is built on from the lesson settings, under Sources. Each page then lists the lessons written from it, so you always know which training depends on which doc.',
        'Your "Refund policy" page shows that two lessons in Customer Support Academy cite it.'
      ),
      differentiator(
        2,
        'Drift alerts: docs change, lessons follow',
        'When a cited page changes, including a page synced from Notion or Confluence, the lessons that cite it appear in Needs review with the changed blocks highlighted. Once someone confirms the lessons are still right, the course team is told. Training never quietly goes out of date.',
        'The refund window changes from 14 to 30 days. The refund lesson is flagged until a tutor updates it or marks it as still right.'
      ),
      differentiator(
        3,
        'One click from a doc to a lesson',
        '"Create a lesson from this page" drafts a lesson from a copy of the page and keeps the citation. "Convert to course" turns a long page into a course, with its headings as sections and lessons.',
        'Turn your onboarding handbook into a self-paced course for new hires in a few minutes.'
      ),
      differentiator(
        4,
        'Learner notes go into their own Knowledge Base',
        'Notes a learner takes beside a lesson are saved as private pages in their My notes, linked to that lesson. Learners keep a personal knowledge base that grows with every course.',
        'A student reviews their notes from every lesson in one place before an exam.'
      ),
      differentiator(
        5,
        'From help article to course',
        'Help-center articles can show related courses, so self-serve readers become enrolled learners. Turn it on with the related courses setting on your help site.',
        'A reader looking up "How to set up billing" sees your "Billing essentials" course under the article.'
      ),
      differentiator(
        6,
        'One Knowledge Base, three audiences',
        'Each space is team only (admins and tutors), members (anyone signed in to your academy) or anyone (your public help center). Internal SOPs, learner resources and customer help live in one tree with one set of permissions.',
        'A "Team handbook" space, a "Student handbook" space and a "Help center" space, side by side.'
      ),
      differentiator(
        7,
        'Ask AI that respects who is asking',
        'Ask AI answers only from the pages the reader is allowed to see, and shows its sources. It uses the same AI credits as the course AI tutor.',
        'A visitor on your help center gets an answer from public articles only, never from your internal runbooks.'
      ),
      differentiator(
        8,
        'The same editor as lessons',
        'Pages use the lesson block editor, with video, embeds, callouts, tables and more. Content moves between the Knowledge Base and your courses without reformatting.',
        'Paste a product video and a step-by-step table into a page, then reuse both in a lesson.'
      ),
      differentiator(
        9,
        'One brand, one domain',
        'Your help center sits under your academy site and theme, with hero styles, topic cards and search. Learners never bounce between a docs tool and an LMS.',
        'yourschool.classroomio.com/help shows your logo, colours and courses.'
      ),
      differentiator(
        10,
        'Built for agents',
        `The ${link(API_DOCS_URL, 'public API')} and the ${link(MCP_DOCS_URL, 'MCP server')} let AI agents search and ask the Knowledge Base, write pages, cite pages in lessons and create lessons from docs.`,
        'An agent drafts release notes as a page and cites it in the "What is new" lesson.'
      ),
      differentiator(
        11,
        'Trust signals',
        'Pages have owners and can be verified for a set period. Expired verifications, and pages that changed since lessons cited them, land in Needs review. Version history keeps every edit, and help-center readers can say whether an article was helpful.',
        'Your security policy shows "Verified" until its 90-day review is due.'
      ),
      differentiator(
        12,
        'Bring your existing docs',
        'Connect Notion or Confluence under Sources. Synced pages stay read-only here and keep updating, so writers stay in the tools they know while your academy and help center stay current.',
        'Your field team keeps writing SOPs in Confluence, and the course that teaches them stays in step.'
      ),
      differentiator(
        13,
        'Go deeper and required reading',
        'Learners see the pages a lesson cites beside it, under Go deeper, and read them without leaving the lesson. Mark a cited page as Required in the lesson settings, under Sources, and learners must read it to the end before they can complete the lesson. Lessons that complete when their videos are watched wait for it too.',
        'Learners open your "Refund policy" page from the refund lesson and read it to the end before the lesson counts as complete.'
      ),
      heading(2, 'What we are not'),
      paragraph('We would rather you know up front. The ClassroomIO Knowledge Base does not include:'),
      bulletList([
        'A support inbox, ticketing or live chat.',
        'A chatbot widget to embed on other websites. Ask AI lives in your help center and in the API and MCP.',
        'Automatic writing or updating of docs. Drift alerts tell you what changed, and people make the fix.',
        'A custom domain for the help center yet. It uses your academy address with a path, such as /help.'
      ]),
      heading(2, 'Next steps'),
      checklist([
        'Create a space: choose <strong>New space</strong> under Spaces in the sidebar and pick who can read it.',
        'Publish your help site: add pages to a space anyone can read, publish them, then open <strong>Help site</strong> in the sidebar.',
        'Connect Notion or Confluence from <strong>Sources</strong> to bring in the docs you already have.',
        'Cite a page in a lesson: open a lesson, go to its settings, and add the page under <strong>Sources</strong>. Or open a page and choose <strong>Create a lesson from this page</strong>.',
        'Start from a template: open <strong>Templates</strong> at the bottom of the sidebar for help articles, SOPs, onboarding handbooks and course outlines.'
      ]),
      divider(),
      paragraph('<em>Questions or ideas? Leave a comment on this page for your team.</em>')
    )
  }
];
