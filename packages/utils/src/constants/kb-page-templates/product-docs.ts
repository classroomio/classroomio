import {
  bulletList,
  callout,
  checklist,
  codeBlock,
  divider,
  heading,
  numberedList,
  page,
  paragraph,
  quote,
  table,
  tableOfContents
} from './html';
import type { ProductDocsTemplateId } from './ids';
import type { KbBuiltInTemplateDefinition } from './types';

export const PRODUCT_DOCS_TEMPLATES: KbBuiltInTemplateDefinition<ProductDocsTemplateId>[] = [
  {
    id: 'product_guide',
    category: 'product_docs',
    title: 'Product Guide',
    icon: '📘',
    coverPhotoId: '1460925895917-afdab827c52f',
    description: 'A complete multi-page guide: overview, core concepts, everyday workflows, settings and FAQ.',
    html: page(
      callout(
        'tip',
        '<strong>How to use this template:</strong> replace the example product, <em>Relay</em>, with yours. Keep the order: readers expect an overview first, then concepts, then tasks.'
      ),
      tableOfContents(),
      heading(2, 'What Relay does'),
      paragraph(
        'Relay helps support teams answer customer questions faster by routing every conversation to the right person, with the context they need already attached.'
      ),
      heading(2, 'Who this guide is for'),
      table(
        ['Reader', 'Start with', 'You will learn'],
        [
          ['New admins', 'Core concepts', 'How workspaces, inboxes and rules fit together'],
          ['Agents', 'Everyday workflows', 'How to claim, reply to and close conversations'],
          ['Team leads', 'Settings & permissions', 'How to manage seats, roles and reporting']
        ]
      ),
      heading(2, 'How this guide is organised'),
      bulletList([
        '<strong>Core concepts</strong>: the building blocks and the words we use for them.',
        '<strong>Everyday workflows</strong>: step-by-step tasks for the things people do daily.',
        '<strong>Settings &amp; permissions</strong>: every setting, what it changes and who can change it.',
        '<strong>FAQ</strong>: short answers to the questions we hear most.'
      ]),
      callout('info', 'Looking for something specific? Use search in the top bar, or ask the help site assistant.')
    ),
    children: [
      {
        title: 'Core concepts',
        icon: '🧩',
        html: page(
          paragraph('Relay is built from four building blocks. Learn these and the rest of the product follows.'),
          table(
            ['Concept', 'What it is', 'Example'],
            [
              ['Workspace', 'Your company account. Billing and members live here.', 'Acme Inc.'],
              ['Inbox', 'A queue of conversations from one channel.', 'support@acme.com'],
              ['Rule', 'An automation that runs when a conversation matches conditions.', 'Tag VIP customers'],
              ['View', 'A saved filter across one or more inboxes.', 'Unassigned, older than 4h']
            ]
          ),
          heading(2, 'How a conversation flows'),
          numberedList([
            'A customer writes in through email, chat or the API.',
            'Rules run in order and can tag, assign or prioritise the conversation.',
            'An agent claims it from a view and replies.',
            'The conversation closes and feeds your reports.'
          ]),
          callout(
            'important',
            'Rules run top to bottom and stop at the first rule marked <strong>Stop processing</strong>.'
          )
        )
      },
      {
        title: 'Everyday workflows',
        icon: '🔁',
        html: page(
          heading(2, 'Claim and reply to a conversation'),
          numberedList([
            'Open <strong>Views → Unassigned</strong>.',
            'Select a conversation and press <code>C</code> to claim it.',
            'Write your reply. Type <code>/</code> to insert a saved reply.',
            'Press <code>Cmd + Enter</code> to send and close, or <code>Enter</code> to send only.'
          ]),
          heading(2, 'Hand a conversation to a teammate'),
          paragraph('Use <strong>Reassign</strong> and add an internal note so the next person has the context.'),
          callout('tip', 'Mention a teammate with <code>@name</code> in a note to notify them without reassigning.'),
          heading(2, 'Daily checklist for agents'),
          checklist([
            'Clear your assigned conversations older than 24 hours',
            'Check the "Waiting on us" view',
            'Flag product bugs in the #support-escalations channel'
          ])
        )
      },
      {
        title: 'Settings & permissions',
        icon: '⚙️',
        html: page(
          paragraph('Only workspace admins can change the settings below unless the table says otherwise.'),
          table(
            ['Setting', 'Where', 'Who can change it'],
            [
              ['Business hours', 'Settings → General', 'Admins'],
              ['Saved replies', 'Settings → Replies', 'Admins and team leads'],
              ['Notification preferences', 'Profile → Notifications', 'Everyone, for themselves'],
              ['Seats and billing', 'Settings → Billing', 'Owners only']
            ]
          ),
          heading(2, 'Roles'),
          bulletList([
            '<strong>Owner</strong>: everything, including billing and deleting the workspace.',
            '<strong>Admin</strong>: manages members, inboxes and rules.',
            '<strong>Agent</strong>: works conversations in the inboxes they belong to.'
          ]),
          callout('warning', 'Removing a member returns their open conversations to the inbox, unassigned.')
        )
      },
      {
        title: 'FAQ',
        icon: '❓',
        html: paragraph('Short answers to the questions we hear most.'),
        blocks: [
          {
            type: 'accordion',
            items: [
              {
                title: 'Can I connect more than one email address?',
                body: 'Yes. Each address becomes its own inbox, and views can combine them.'
              },
              {
                title: 'Do customers see internal notes?',
                body: 'No. Notes are only visible to your team and are shown with a yellow background.'
              },
              {
                title: 'How long do you keep conversation history?',
                body: 'For as long as your workspace exists. You can export or delete it at any time.'
              }
            ]
          },
          {
            type: 'note',
            html: callout('info', 'Still stuck? Contact support from <strong>Help → Contact us</strong>.')
          }
        ]
      }
    ]
  },
  {
    id: 'feature_overview',
    category: 'product_docs',
    title: 'Feature Overview',
    icon: '✨',
    coverPhotoId: '1551434678-e076c223a692',
    description: 'Explain one feature: the problem it solves, how it works, plan availability and limits.',
    html: page(
      callout('tip', 'Write one page per feature. Lead with the problem the reader has, not with the feature name.'),
      heading(2, 'Scheduled reports'),
      paragraph(
        'Scheduled reports email a snapshot of any dashboard to the people who need it, every day, week or month, so nobody has to remember to check.'
      ),
      heading(2, 'Why it matters'),
      bulletList([
        'Leaders get numbers in their inbox without logging in.',
        'Teams spot trends earlier because the report arrives on a rhythm.',
        'Everyone looks at the same numbers, taken at the same time.'
      ]),
      heading(2, 'How it works'),
      numberedList([
        'Open any dashboard and choose <strong>Schedule</strong>.',
        'Pick the frequency, the time and the time zone.',
        'Add recipients. They do not need an account.',
        'Save. The first report goes out at the next scheduled time.'
      ]),
      heading(2, 'Availability'),
      table(
        ['Plan', 'Schedules', 'Recipients per schedule', 'Formats'],
        [
          ['Free', '1', '3', 'PDF'],
          ['Pro', '20', '25', 'PDF, CSV'],
          ['Enterprise', 'Unlimited', 'Unlimited', 'PDF, CSV, XLSX']
        ]
      ),
      heading(2, 'Limits and known behaviour'),
      callout(
        'warning',
        'A report skips its run when the dashboard takes longer than 5 minutes to load. The next run is not affected.'
      ),
      bulletList([
        'Filters are saved with the schedule; later changes to the dashboard filters do not apply.',
        'Recipients outside your domain need an admin to allow external sharing.'
      ]),
      heading(2, 'Related'),
      bulletList(['Dashboards: build and share', 'Exporting data', 'Managing external sharing'])
    )
  },
  {
    id: 'getting_started',
    category: 'product_docs',
    title: 'Getting Started',
    icon: '🚀',
    coverPhotoId: '1498050108023-c5249f4df085',
    description: 'A quick start that takes a new user from sign-up to a first result in about ten minutes.',
    html: page(
      paragraph('Welcome! This guide gets you from a new account to your first result in about ten minutes.'),
      callout('info', '<strong>Before you start:</strong> you need an account with admin access and a modern browser.'),
      tableOfContents(),
      heading(2, 'Your first ten minutes'),
      checklist([
        'Create your workspace and pick a name',
        'Connect your first data source',
        'Invite one teammate',
        'Publish your first dashboard'
      ]),
      heading(2, 'What you will have at the end'),
      paragraph(
        'A live dashboard your team can open, fed by real data, with one teammate already working alongside you.'
      ),
      callout('tip', 'Follow the sub-pages in order. Each one ends where the next one starts.')
    ),
    children: [
      {
        title: '1. Create your workspace',
        icon: '🏁',
        html: page(
          numberedList([
            'Go to the sign-up page and enter your work email.',
            'Confirm the email we send you.',
            'Name your workspace. Use your company name so teammates recognise it.',
            'Choose your region. This decides where your data is stored.'
          ]),
          callout('warning', 'Pick the region carefully: moving a workspace between regions needs a support request.')
        )
      },
      {
        title: '2. Connect your data',
        icon: '🔌',
        html: page(
          paragraph(
            'Choose a source from <strong>Settings → Sources</strong>. Most teams start with a spreadsheet or a database.'
          ),
          table(
            ['Source', 'Setup time', 'Refresh'],
            [
              ['Google Sheets', '1 minute', 'Every 15 minutes'],
              ['PostgreSQL', '5 minutes', 'Every 5 minutes'],
              ['CSV upload', '1 minute', 'Manual']
            ]
          ),
          paragraph('Connecting a database? Allow our IP addresses first:'),
          codeBlock('bash', '# Allow inbound connections from these addresses\n203.0.113.10\n203.0.113.11')
        )
      },
      {
        title: '3. Invite your team',
        icon: '👋',
        html: page(
          paragraph(
            'Open <strong>Settings → Members</strong>, choose <strong>Invite</strong> and paste one or more emails.'
          ),
          bulletList([
            '<strong>Editors</strong> can build and change dashboards.',
            '<strong>Viewers</strong> can only open what is shared with them, and do not use a paid seat.'
          ]),
          callout('tip', 'Invite one person who will use the product daily. Early feedback beats a big launch.')
        )
      }
    ]
  },
  {
    id: 'release_notes',
    category: 'product_docs',
    title: 'Release Notes',
    icon: '📣',
    coverPhotoId: '1504384308090-c894fdcc538d',
    description: 'A changelog with dated releases grouped into new, improved and fixed, ready to publish.',
    html: page(
      paragraph('Everything we ship, newest first. Subscribe from the help site to get these by email.'),
      callout('tip', 'Write for customers, not engineers: say what they can do now, then link to the guide.'),
      heading(2, 'Version 2.4 · December 2026'),
      heading(3, '✨ New'),
      bulletList([
        '<strong>Scheduled reports.</strong> Email any dashboard on a daily, weekly or monthly rhythm.',
        '<strong>Dark mode.</strong> Follows your system setting, or pick it under Profile → Appearance.'
      ]),
      heading(3, '⚡ Improved'),
      bulletList([
        'Dashboards with many charts load up to 40% faster.',
        'Search now matches comments and descriptions.'
      ]),
      heading(3, '🐛 Fixed'),
      bulletList([
        'CSV exports used the wrong time zone for some workspaces.',
        'The invite email could arrive twice when resent quickly.'
      ]),
      divider(),
      heading(2, 'Version 2.3 · November 2026'),
      heading(3, '✨ New'),
      bulletList(['<strong>Single sign-on</strong> with Okta and Microsoft Entra ID on the Enterprise plan.']),
      heading(3, '🐛 Fixed'),
      bulletList(['Chart legends overlapped on narrow screens.']),
      divider(),
      callout(
        'info',
        '<strong>Breaking changes</strong> are always announced 30 days ahead, here and by email to admins.'
      )
    )
  },
  {
    id: 'product_faq',
    category: 'product_docs',
    title: 'FAQ',
    icon: '💬',
    coverPhotoId: '1553877522-43269d4ea984',
    description: 'Frequently asked questions grouped by topic, with short answers and links to the full guides.',
    html: page(
      paragraph('Short answers to the questions we hear most, grouped by topic. Open a question to read the answer.'),
      heading(2, 'Account')
    ),
    blocks: [
      {
        type: 'accordion',
        items: [
          {
            title: 'How do I change the email on my account?',
            body: 'Go to Profile → Account, enter the new address and confirm it from your inbox.'
          },
          {
            title: 'Can I have more than one workspace?',
            body: 'Yes. Use the workspace switcher in the top-left corner to create or switch workspaces.'
          }
        ]
      },
      { type: 'note', html: heading(2, 'Billing') },
      {
        type: 'accordion',
        items: [
          {
            title: 'When am I charged?',
            body: 'On the same day each month or year, starting from the day you upgraded.'
          },
          {
            title: 'Do you offer discounts?',
            body: 'Yes. Non-profits get 50% off, education gets 40% off, and annual billing gives you 2 months free.'
          }
        ]
      },
      { type: 'note', html: heading(2, 'Security') },
      {
        type: 'accordion',
        items: [
          {
            title: 'Where is my data stored?',
            body: 'In the region you chose when you created your workspace: the EU or the US.'
          }
        ]
      },
      {
        type: 'note',
        html: callout('info', 'Did not find your question? <strong>Contact support</strong> and we will add it here.')
      }
    ]
  },
  {
    id: 'troubleshooting_guide',
    category: 'product_docs',
    title: 'Troubleshooting Guide',
    icon: '🩺',
    coverPhotoId: '1515879218367-8466d910aaa4',
    description: 'Symptom, cause and fix for common problems, with quick checks before contacting support.',
    html: page(
      paragraph('Most problems have a quick fix. Start with the checks below, then find your symptom.'),
      heading(2, 'Quick checks'),
      checklist([
        'Refresh the page, then sign out and back in',
        'Check the status page for an ongoing incident',
        'Try a private browser window to rule out extensions',
        'Confirm you have access to the item you are opening'
      ]),
      heading(2, 'Common problems'),
      table(
        ['Symptom', 'Likely cause', 'Fix'],
        [
          ['Dashboard shows "No data"', 'The source failed to refresh', 'Open Sources and choose Retry'],
          ['Invite link has expired', 'Links last 7 days', 'Ask an admin to resend the invite'],
          ['Charts load slowly', 'A very large date range', 'Narrow the range or add a filter']
        ]
      ),
      heading(2, 'Sync errors'),
      paragraph('When a source fails, the error code tells you what to do next:'),
      codeBlock(
        'text',
        'ERR_AUTH_EXPIRED    Reconnect the source from Settings → Sources\nERR_RATE_LIMITED    Wait 15 minutes; the next sync retries on its own\nERR_SCHEMA_CHANGED  A column was renamed; update the field mapping'
      ),
      callout('warning', 'Never share passwords or API keys with support. We will never ask for them.'),
      heading(2, 'Still stuck?'),
      paragraph('Contact support with the steps you tried, a screenshot, and the time the problem happened.')
    )
  },
  {
    id: 'api_integration_guide',
    category: 'product_docs',
    title: 'API & Integration Guide',
    icon: '🔗',
    coverPhotoId: '1555066931-4365d14bab8c',
    description: 'Developer docs with authentication, endpoints, webhooks and errors, with code samples.',
    html: page(
      paragraph('Use the REST API to read and write your data from your own systems. All requests use HTTPS and JSON.'),
      table(
        ['Item', 'Value'],
        [
          ['Base URL', '<code>https://api.example.com/v1</code>'],
          ['Format', 'JSON request and response bodies'],
          ['Authentication', 'Bearer API key'],
          ['Rate limit', '600 requests per minute per key']
        ]
      ),
      heading(2, 'Your first request'),
      codeBlock('bash', 'curl https://api.example.com/v1/projects \\\n  -H "Authorization: Bearer $API_KEY"'),
      callout('tip', 'Every example in these docs works as-is once you set <code>API_KEY</code> in your shell.'),
      heading(2, 'In this guide'),
      bulletList(['Authentication', 'Endpoints', 'Webhooks', 'Errors & rate limits'])
    ),
    children: [
      {
        title: 'Authentication',
        icon: '🔑',
        html: page(
          paragraph(
            'Create a key under <strong>Settings → API keys</strong>. A key acts with the permissions of the role you pick.'
          ),
          codeBlock(
            'javascript',
            "const response = await fetch('https://api.example.com/v1/me', {\n  headers: { Authorization: 'Bearer ' + process.env.API_KEY }\n});\nconst me = await response.json();"
          ),
          callout('warning', 'Keep keys on your server. Never ship them in browser or mobile code.'),
          heading(2, 'Rotating a key'),
          numberedList(['Create a new key.', 'Deploy it to your servers.', 'Revoke the old key.'])
        )
      },
      {
        title: 'Endpoints',
        icon: '📡',
        html: page(
          table(
            ['Method', 'Path', 'Description'],
            [
              ['<code>GET</code>', '<code>/projects</code>', 'List projects'],
              ['<code>POST</code>', '<code>/projects</code>', 'Create a project'],
              ['<code>GET</code>', '<code>/projects/{id}</code>', 'Get one project'],
              ['<code>PATCH</code>', '<code>/projects/{id}</code>', 'Update a project'],
              ['<code>DELETE</code>', '<code>/projects/{id}</code>', 'Delete a project']
            ]
          ),
          heading(2, 'Create a project'),
          codeBlock(
            'bash',
            'curl -X POST https://api.example.com/v1/projects \\\n  -H "Authorization: Bearer $API_KEY" \\\n  -H "Content-Type: application/json" \\\n  -d \'{"name": "Website redesign"}\''
          ),
          heading(2, 'Response'),
          codeBlock(
            'json',
            '{\n  "id": "prj_8f2a",\n  "name": "Website redesign",\n  "createdAt": "2026-12-24T10:00:00Z"\n}'
          ),
          paragraph('List endpoints are paginated with <code>?page=</code> and <code>?limit=</code> (at most 100).')
        )
      },
      {
        title: 'Webhooks',
        icon: '🪝',
        html: page(
          paragraph('Webhooks send a POST request to your URL when something changes, so you do not have to poll.'),
          table(
            ['Event', 'Sent when'],
            [
              ['<code>project.created</code>', 'A project is created'],
              ['<code>project.updated</code>', 'Any field on a project changes'],
              ['<code>member.invited</code>', 'Someone is invited to the workspace']
            ]
          ),
          heading(2, 'Verify the signature'),
          codeBlock(
            'javascript',
            "import crypto from 'node:crypto';\n\nfunction isValid(body, signature, secret) {\n  const expected = crypto.createHmac('sha256', secret).update(body).digest('hex');\n  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));\n}"
          ),
          callout(
            'important',
            'Respond with a 2xx status within 10 seconds. Failed deliveries are retried for 24 hours.'
          )
        )
      },
      {
        title: 'Errors & rate limits',
        icon: '🚦',
        html: page(
          table(
            ['Status', 'Meaning', 'What to do'],
            [
              ['400', 'The request is invalid', 'Read the field and error in the response'],
              ['401', 'Missing or invalid key', 'Check the Authorization header'],
              ['404', 'Not found', 'Check the id and your permissions'],
              ['429', 'Too many requests', 'Wait for the Retry-After header, then retry']
            ]
          ),
          codeBlock('json', '{\n  "error": "Name is required",\n  "code": "VALIDATION_ERROR",\n  "field": "name"\n}'),
          quote('Retry 429 and 5xx responses with exponential backoff. Do not retry other 4xx errors.')
        )
      }
    ]
  }
];
