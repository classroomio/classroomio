/* Seed data for the knowledge base prototype. Halden is a fictional grid operator. */

const PEOPLE = {
  ada: { name: 'Ada Obi', initials: 'AO' },
  tunde: { name: 'Tunde Bakare', initials: 'TB' },
  sam: { name: 'Sam Reyes', initials: 'SR' },
  ellena: { name: 'Ellena Park', initials: 'EP' }
};

const ME = 'ada';

const SPACES = [
  { id: 'help', name: 'Customer Help', icon: 'life', visibility: 'public', source: null },
  { id: 'ops', name: 'Field Operations', icon: 'zap', visibility: 'members', source: 'confluence' },
  { id: 'people', name: 'People & Policies', icon: 'users', visibility: 'team', source: 'notion' },
  { id: 'eng', name: 'Engineering', icon: 'code', visibility: 'team', source: null }
];

const VISIBILITY = {
  team: { label: 'Team only', hint: 'Admins and tutors in Halden' },
  members: { label: 'Members', hint: 'Anyone with an account in your academy' },
  public: { label: 'Anyone', hint: 'Published on your help site' }
};

const COURSES = {
  safety: { title: 'Field Safety 101', lessons: 9 },
  support: { title: 'Customer Support Onboarding', lessons: 12 }
};

const PAGES = [
  // Customer Help — native, public
  {
    id: 'getting-started',
    space: 'help',
    parent: null,
    title: 'Getting started',
    owner: 'ellena',
    updatedBy: 'ellena',
    updated: '3d ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 14 Feb' }
  },
  {
    id: 'set-up-account',
    space: 'help',
    parent: 'getting-started',
    title: 'Set up your account',
    owner: 'ellena',
    updatedBy: 'ellena',
    updated: '3d ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 14 Feb' }
  },
  {
    id: 'read-meter',
    space: 'help',
    parent: 'getting-started',
    title: 'Read your smart meter',
    owner: 'sam',
    updatedBy: 'sam',
    updated: '1w ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 2 Jan' }
  },
  {
    id: 'billing',
    space: 'help',
    parent: null,
    title: 'Billing',
    owner: 'sam',
    updatedBy: 'sam',
    updated: '2w ago',
    status: 'published',
    verify: { state: 'none' }
  },
  {
    id: 'understand-bill',
    space: 'help',
    parent: 'billing',
    title: 'Understand your bill',
    owner: 'sam',
    updatedBy: 'tunde',
    updated: '2w ago',
    status: 'published',
    verify: { state: 'expired', label: '4 days ago' }
  },
  {
    id: 'payment-plans',
    space: 'help',
    parent: 'billing',
    title: 'Payment plans',
    owner: 'sam',
    updatedBy: 'ada',
    updated: '5m ago',
    status: 'draft',
    verify: { state: 'none' }
  },
  {
    id: 'outages',
    space: 'help',
    parent: null,
    title: 'Outages',
    owner: 'ada',
    updatedBy: 'ada',
    updated: '1d ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 20 Mar' }
  },
  {
    id: 'report-outage',
    space: 'help',
    parent: 'outages',
    title: 'Report an outage',
    owner: 'ada',
    updatedBy: 'ada',
    updated: '1h ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 20 Mar' },
    usedIn: [{ course: 'support', lesson: 'Handling outage calls' }]
  },
  {
    id: 'during-outage',
    space: 'help',
    parent: 'outages',
    title: 'What happens during an outage',
    owner: 'ada',
    updatedBy: 'tunde',
    updated: '6d ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 20 Mar' }
  },

  // Field Operations — synced from Confluence
  {
    id: 'safety',
    space: 'ops',
    parent: null,
    title: 'Safety',
    owner: 'tunde',
    updatedBy: 'tunde',
    updated: '14m ago',
    status: 'published',
    verify: { state: 'none' },
    source: { kind: 'confluence', path: 'OPS › Safety' }
  },
  {
    id: 'lockout-tagout',
    space: 'ops',
    parent: 'safety',
    title: 'Lockout/tagout procedure',
    owner: 'tunde',
    updatedBy: 'tunde',
    updated: '14m ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 1 Mar' },
    source: {
      kind: 'confluence',
      path: 'OPS › Safety › Lockout/tagout',
      changed: 'Step 4 changed in Confluence 14 minutes ago'
    },
    usedIn: [
      { course: 'safety', lesson: 'Isolation basics' },
      { course: 'safety', lesson: 'Lockout/tagout in practice' }
    ]
  },
  {
    id: 'ppe',
    space: 'ops',
    parent: 'safety',
    title: 'PPE requirements',
    owner: 'tunde',
    updatedBy: 'tunde',
    updated: '3w ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 1 Mar' },
    source: { kind: 'confluence', path: 'OPS › Safety › PPE' },
    usedIn: [{ course: 'safety', lesson: 'Dressing for the job' }]
  },
  {
    id: 'substations',
    space: 'ops',
    parent: null,
    title: 'Substations',
    owner: 'tunde',
    updatedBy: 'sam',
    updated: '2d ago',
    status: 'published',
    verify: { state: 'none' },
    source: { kind: 'confluence', path: 'OPS › Substations' }
  },
  {
    id: 'switching',
    space: 'ops',
    parent: 'substations',
    title: 'Switching sequence',
    owner: 'tunde',
    updatedBy: 'sam',
    updated: '2d ago',
    status: 'published',
    verify: { state: 'none' },
    source: { kind: 'confluence', path: 'OPS › Substations › Switching' }
  },
  {
    id: 'inspection',
    space: 'ops',
    parent: 'substations',
    title: 'Monthly inspection checklist',
    owner: 'sam',
    updatedBy: 'sam',
    updated: '1mo ago',
    status: 'published',
    verify: { state: 'none' },
    source: { kind: 'confluence', path: 'OPS › Substations › Inspection' }
  },

  // People & Policies — synced from Notion
  {
    id: 'onboarding',
    space: 'people',
    parent: null,
    title: 'Your first week',
    owner: 'ellena',
    updatedBy: 'ellena',
    updated: '1w ago',
    status: 'published',
    verify: { state: 'ok', label: 'until 10 Jan' },
    source: { kind: 'notion', path: 'People wiki › Onboarding' }
  },
  {
    id: 'expenses',
    space: 'people',
    parent: null,
    title: 'Expenses policy',
    owner: 'ellena',
    updatedBy: 'ellena',
    updated: '4mo ago',
    status: 'published',
    verify: { state: 'expired', label: '3 weeks ago' },
    source: { kind: 'notion', path: 'People wiki › Policies › Expenses' }
  },
  {
    id: 'remote',
    space: 'people',
    parent: null,
    title: 'Remote work',
    owner: 'ellena',
    updatedBy: 'ellena',
    updated: '2mo ago',
    status: 'published',
    verify: { state: 'none' },
    source: { kind: 'notion', path: 'People wiki › Policies › Remote work' }
  },

  // Engineering — native, team only
  {
    id: 'runbooks',
    space: 'eng',
    parent: null,
    title: 'Runbooks',
    owner: 'sam',
    updatedBy: 'sam',
    updated: '4d ago',
    status: 'published',
    verify: { state: 'none' }
  },
  {
    id: 'on-call',
    space: 'eng',
    parent: 'runbooks',
    title: 'On-call handbook',
    owner: 'sam',
    updatedBy: 'ada',
    updated: '20m ago',
    status: 'published',
    verify: { state: 'none' }
  },
  {
    id: 'meter-pipeline',
    space: 'eng',
    parent: 'runbooks',
    title: 'Meter data pipeline',
    owner: 'sam',
    updatedBy: 'sam',
    updated: '4d ago',
    status: 'draft',
    verify: { state: 'none' }
  },
  {
    id: 'architecture',
    space: 'eng',
    parent: null,
    title: 'Architecture overview',
    owner: 'tunde',
    updatedBy: 'tunde',
    updated: '3mo ago',
    status: 'published',
    verify: { state: 'expired', label: '2 months ago' }
  }
];

const BLOCKS = {
  'report-outage': [
    {
      t: 'p',
      html: 'If your power goes out, check whether it is only your home before you report it. Most outages in your area are already known to us within a few minutes.'
    },
    {
      t: 'callout',
      html: 'If you see a fallen power line, stay at least 10 metres away and call <b>0800 555 0199</b>. Do not report it online.'
    },
    { t: 'h2', text: 'Check your home first' },
    {
      t: 'ol',
      items: [
        'Look at your fuse box. If a switch has tripped, turn it back on.',
        'Ask a neighbour whether their power is off too.',
        'Open the outage map to see if we already know about it.'
      ]
    },
    { t: 'video', title: 'How to check your fuse box', duration: '2:14' },
    { t: 'h2', text: 'Report it' },
    {
      t: 'p',
      html: 'Sign in to your account and choose <b>Report an outage</b>. We text you when a crew is on the way and again when power is back.'
    },
    { t: 'image', caption: 'The outage map shows known outages and when power should be back.' },
    { t: 'h2', text: 'How long it takes' },
    {
      t: 'p',
      html: 'Most outages are fixed within 4 hours. During storms it can take longer; see <a class="pg-link" data-page="during-outage">What happens during an outage</a>.'
    }
  ],
  'lockout-tagout': [
    {
      t: 'p',
      html: 'Use this procedure before any work on equipment that can store or release energy. Every person working on the equipment applies their own lock.'
    },
    { t: 'h2', text: 'Before you start' },
    {
      t: 'todo',
      items: [
        { text: 'Permit to work is signed', done: true },
        { text: 'Everyone affected has been told', done: true },
        { text: 'Your personal lock and tag are with you', done: false }
      ]
    },
    { t: 'h2', text: 'Procedure' },
    {
      t: 'ol',
      items: [
        'Shut the equipment down with its normal controls.',
        'Isolate every energy source: electrical, hydraulic, pneumatic, stored.',
        'Apply your lock and tag to each isolation point.',
        '<mark>Release stored energy and wait 5 minutes before testing.</mark>',
        'Test for zero energy with a calibrated tester.'
      ]
    },
    { t: 'slides', title: 'Lockout/tagout walkthrough', count: 14 },
    { t: 'document', name: 'LOTO-permit-template.pdf', meta: 'PDF · 3 pages' },
    { t: 'h2', text: 'Removing locks' },
    {
      t: 'p',
      html: 'Only the person who applied a lock can remove it. If they are not on site, follow <b>Lock removal by supervisor</b>.'
    }
  ],
  'on-call': [
    {
      t: 'p',
      html: 'You are on call for one week at a time, Monday 09:00 to Monday 09:00. This page is the short version; the runbooks have the detail.'
    },
    { t: 'h2', text: 'When you get paged' },
    {
      t: 'ul',
      items: [
        'Acknowledge within 5 minutes.',
        'Post in #incidents with what you know so far.',
        'Open the runbook for the alert. Every alert links to one.'
      ]
    },
    { t: 'code', text: 'halden-cli incident open --sev 2 --title "Meter ingest lag"' },
    { t: 'quote', html: 'If you are unsure whether it is an incident, it is. Downgrading later is free.' },
    { t: 'p', html: 'Type <b>/</b> on an empty line to add a block. Try a video, slides or a document.' }
  ],
  expenses: [
    {
      t: 'p',
      html: 'Claim expenses within 30 days through the finance portal. Attach a receipt for anything over £25.'
    },
    { t: 'h2', text: 'What you can claim' },
    {
      t: 'ul',
      items: [
        'Travel to sites more than 20 miles from your base',
        'Meals when you work away overnight, up to £35 a day',
        'Safety equipment not provided by stores'
      ]
    }
  ]
};

const SOURCES = [
  {
    id: 'confluence',
    name: 'Confluence',
    glyph: 'C',
    account: 'halden.atlassian.net',
    status: 'synced',
    lastSync: '14 minutes ago',
    pages: 186,
    schedule: 'hourly',
    restrictions: true,
    spaces: [
      { key: 'OPS', name: 'Field Operations', pages: 142, sync: true, into: 'ops' },
      { key: 'SUP', name: 'Support playbooks', pages: 44, sync: true, into: 'ops' },
      { key: 'FIN', name: 'Finance', pages: 61, sync: false, into: null }
    ],
    activity: [
      {
        when: 'Today, 09:12',
        summary: '1 page changed',
        items: ['Lockout/tagout procedure — step 4 changed. Used in 2 lessons; marked for review.']
      },
      { when: 'Today, 08:12', summary: 'No changes', items: [] },
      {
        when: 'Yesterday, 16:12',
        summary: '3 pages changed, 1 added, 2 skipped',
        items: [
          'Switching sequence — edited',
          'Monthly inspection checklist — edited',
          'PPE requirements — edited',
          'Hot work permits — added',
          '2 pages skipped because they are restricted in Confluence'
        ]
      }
    ]
  },
  {
    id: 'notion',
    name: 'Notion',
    glyph: 'N',
    account: 'Halden workspace',
    status: 'synced',
    lastSync: '1 hour ago',
    pages: 38,
    schedule: 'daily',
    restrictions: true,
    spaces: [
      { key: 'people', name: 'People wiki', pages: 38, sync: true, into: 'people' },
      { key: 'product', name: 'Product roadmap', pages: 112, sync: false, into: null }
    ],
    activity: [{ when: 'Today, 08:00', summary: 'No changes', items: [] }]
  }
];

const PROVIDERS = [
  { id: 'confluence', name: 'Confluence', glyph: 'C', hint: 'Spaces and page trees' },
  { id: 'notion', name: 'Notion', glyph: 'N', hint: 'Pages and wikis' },
  { id: 'drive', name: 'Google Drive', glyph: 'G', hint: 'Docs, Slides and PDFs in a folder' },
  { id: 'github', name: 'GitHub', glyph: 'GH', hint: 'Markdown docs in a repository' },
  { id: 'website', name: 'Website', glyph: 'W', hint: 'A docs site or sitemap' },
  { id: 'files', name: 'Upload files', glyph: 'F', hint: 'PDF, Word, PowerPoint, Markdown' }
];

const DRIVE_FOLDERS = [
  { key: 'handbooks', name: 'Handbooks', pages: 23 },
  { key: 'training', name: 'Training decks', pages: 41 },
  { key: 'forms', name: 'Forms & templates', pages: 17 }
];
