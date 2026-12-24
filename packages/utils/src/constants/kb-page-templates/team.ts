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
import type { TeamTemplateId } from './ids';
import type { KbBuiltInTemplateDefinition } from './types';

export const TEAM_TEMPLATES: KbBuiltInTemplateDefinition<TeamTemplateId>[] = [
  {
    id: 'onboarding_handbook',
    category: 'team',
    title: 'Onboarding Handbook',
    icon: '🤝',
    coverPhotoId: '1522071820081-009f0129c71c',
    description: 'Welcome new hires with a first-week plan, tools and access, who to ask, and a 30-60-90 plan.',
    html: page(
      paragraph('<strong>Welcome to the team!</strong> This handbook is your guide to your first weeks with us.'),
      callout(
        'tip',
        'Managers: duplicate this page for each new hire and fill in the names, dates and links before day one.'
      ),
      tableOfContents(),
      heading(2, 'How we work'),
      bulletList([
        '<strong>Write it down.</strong> Decisions live in the Knowledge Base, not in chat.',
        '<strong>Default to open.</strong> Share work early; feedback is a gift.',
        '<strong>Own the outcome.</strong> Ask for help early rather than late.'
      ]),
      heading(2, 'Your first week at a glance'),
      table(
        ['Day', 'Focus', 'With'],
        [
          ['Monday', 'Laptop, accounts and a team lunch', 'Your manager'],
          ['Tuesday', 'Product walkthrough', 'Product lead'],
          ['Wednesday', 'Shadow a customer call', 'Your buddy'],
          ['Thursday', 'Your first small task', 'Your buddy'],
          ['Friday', 'Week-one check-in', 'Your manager']
        ]
      ),
      callout('info', 'Your buddy is your go-to person for any question, however small. There are no silly questions.')
    ),
    children: [
      {
        title: 'Tools & access',
        icon: '🔐',
        html: page(
          paragraph('Request anything missing in the <strong>#it-help</strong> channel.'),
          checklist([
            'Email and calendar',
            'Chat workspace and the #general, #team and #announcements channels',
            'Password manager, with two-factor authentication turned on',
            'Project tracker',
            'Knowledge Base, with edit access to your team space'
          ]),
          callout('warning', 'Never share passwords in chat or email. Use the password manager to share credentials.')
        )
      },
      {
        title: "Who's who",
        icon: '👥',
        html: page(
          table(
            ['Name', 'Role', 'Ask them about'],
            [
              ['Ada Obi', 'Head of Product', 'Roadmap and priorities'],
              ['Tunde Bello', 'Engineering Lead', 'Architecture and code reviews'],
              ['Maya Chen', 'People Ops', 'Leave, payroll and benefits'],
              ['Your buddy', 'Teammate', 'Anything at all']
            ]
          ),
          paragraph('Replace these example names with your team. Link each person to their profile.')
        )
      },
      {
        title: '30-60-90 day plan',
        icon: '🎯',
        html: page(
          heading(2, 'First 30 days: learn'),
          checklist([
            'Meet everyone on your team one-to-one',
            'Read the product guide and the last three release notes',
            'Ship one small improvement'
          ]),
          heading(2, 'Days 31 to 60: contribute'),
          checklist(['Own a project end to end', 'Write or improve one Knowledge Base page']),
          heading(2, 'Days 61 to 90: lead'),
          checklist(['Propose one improvement to how the team works', 'Help onboard the next new hire']),
          callout('tip', 'Review this plan with your manager at the end of each month.')
        )
      }
    ]
  },
  {
    id: 'sop_process',
    category: 'team',
    title: 'SOP / Process',
    icon: '📋',
    coverPhotoId: '1454165804606-c3d57bc86b40',
    description: 'A standard operating procedure with owner, scope, roles, numbered steps and a review date.',
    html: page(
      table(
        ['Field', 'Value'],
        [
          ['Process', 'Monthly invoicing'],
          ['Owner', 'Finance lead'],
          ['Applies to', 'All customer accounts billed by invoice'],
          ['Last reviewed', '24 December 2026'],
          ['Next review', '24 June 2027']
        ]
      ),
      heading(2, 'Purpose'),
      paragraph('Make sure every customer is invoiced correctly and on time, on the first business day of each month.'),
      heading(2, 'Roles'),
      bulletList([
        '<strong>Finance lead</strong>: runs the process and approves invoices over 10,000.',
        '<strong>Account managers</strong>: confirm usage and contract changes.',
        '<strong>Support</strong>: answers customer questions about invoices.'
      ]),
      heading(2, 'Procedure'),
      numberedList([
        'On the last business day of the month, export usage from the billing system.',
        'Ask account managers to confirm any contract changes by 12:00.',
        'Generate draft invoices and spot-check five at random.',
        'Get approval for any invoice over 10,000.',
        'Send invoices on the first business day before 10:00.',
        'Log the run in the finance tracker.'
      ]),
      callout(
        'warning',
        'Do not send invoices for accounts flagged <strong>On hold</strong>. Escalate them to the finance lead.'
      ),
      heading(2, 'Checklist'),
      checklist([
        'Usage exported',
        'Contract changes confirmed',
        'Spot-check done',
        'Approvals received',
        'Invoices sent'
      ]),
      heading(2, 'Change log'),
      table(['Date', 'Change', 'By'], [['24 Dec 2026', 'First version', 'Finance lead']])
    )
  },
  {
    id: 'incident_runbook',
    category: 'team',
    title: 'Incident Runbook',
    icon: '🚨',
    coverPhotoId: '1550751827-4bd374c3f58b',
    description: 'What on-call does when something breaks: severity levels, first steps, commands and comms.',
    html: page(
      callout(
        'important',
        '<strong>Something is broken right now?</strong> Open an incident in #incidents first, then follow the steps below.'
      ),
      tableOfContents(),
      heading(2, 'Severity levels'),
      table(
        ['Level', 'Definition', 'Response'],
        [
          ['SEV1', 'Service down or data at risk for all customers', 'Page on-call now, update every 30 minutes'],
          ['SEV2', 'A major feature is broken for many customers', 'Page on-call, update every hour'],
          ['SEV3', 'Minor issue with a workaround', 'Ticket, fix in business hours']
        ]
      ),
      heading(2, 'First 15 minutes'),
      numberedList([
        'Acknowledge the page and declare yourself incident lead.',
        'Check the dashboards for error rate, latency and recent deploys.',
        'If a deploy went out in the last hour, roll it back.',
        'Post a first update on the status page.'
      ]),
      heading(2, 'Useful commands'),
      codeBlock(
        'bash',
        '# Recent deploys\nkubectl rollout history deployment/api\n\n# Roll back the last deploy\nkubectl rollout undo deployment/api\n\n# Tail errors\nkubectl logs deployment/api --since=15m | grep ERROR'
      ),
      heading(2, 'Communication'),
      table(
        ['Audience', 'Channel', 'Who'],
        [
          ['Customers', 'Status page', 'Incident lead'],
          ['Company', '#incidents', 'Incident lead'],
          ['Enterprise accounts', 'Email', 'Account managers']
        ]
      ),
      heading(2, 'After the incident'),
      checklist([
        'Status page marked resolved',
        'Timeline written in the incident doc',
        'Post-incident review booked within 5 business days'
      ]),
      callout('tip', 'Reviews are blameless. We look for what in the system let the mistake through.')
    )
  },
  {
    id: 'meeting_notes',
    category: 'team',
    title: 'Meeting Notes',
    icon: '🗓️',
    coverPhotoId: '1517245386807-bb43f82c33c4',
    description: 'Agenda, attendees, notes, decisions and action items with owners and due dates.',
    html: page(
      table(
        ['Field', 'Value'],
        [
          ['Date', '24 December 2026'],
          ['Attendees', 'Ada, Tunde, Maya'],
          ['Facilitator', 'Ada'],
          ['Note-taker', 'Maya']
        ]
      ),
      heading(2, 'Agenda'),
      numberedList(['Review last week’s action items (5 min)', 'Q1 launch plan (20 min)', 'Hiring update (5 min)']),
      heading(2, 'Notes'),
      bulletList([
        'Launch date holds at 15 January; the beta feedback was positive.',
        'Two blockers remain: billing emails and the pricing page copy.',
        'The engineering hire accepted and starts on 6 January.'
      ]),
      heading(2, 'Decisions'),
      callout(
        'highlight',
        '<strong>Decided:</strong> ship the launch without the referral programme and add it in February.'
      ),
      heading(2, 'Action items'),
      checklist([
        '<strong>Tunde</strong>: fix the billing email template, by 3 January',
        '<strong>Ada</strong>: final pricing page copy, by 5 January',
        '<strong>Maya</strong>: onboarding plan for the new hire, by 6 January'
      ]),
      divider(),
      paragraph('<em>Next meeting: 31 December 2026</em>')
    )
  },
  {
    id: 'project_brief',
    category: 'team',
    title: 'Project Brief',
    icon: '📐',
    coverPhotoId: '1531403009284-440f080d1e12',
    description: 'One page that aligns everyone: problem, goals, scope, success metrics, timeline and risks.',
    html: page(
      table(
        ['Field', 'Value'],
        [
          ['Project', 'Self-serve onboarding'],
          ['Owner', 'Ada Obi'],
          ['Status', '🟡 In planning'],
          ['Target launch', 'March 2027']
        ]
      ),
      heading(2, 'Problem'),
      paragraph(
        'Most new customers need a call with us before they can start, which slows growth and costs the team 20 hours a week.'
      ),
      heading(2, 'Goals'),
      bulletList([
        'Customers can sign up and reach their first result without talking to us.',
        'Cut onboarding calls by half within one quarter of launch.'
      ]),
      heading(2, 'Scope'),
      table(
        ['In scope', 'Out of scope'],
        [
          ['Sign-up flow and setup checklist', 'Enterprise contracts'],
          ['In-app guides', 'A new pricing model'],
          ['Help center articles', 'Mobile apps']
        ]
      ),
      heading(2, 'Success metrics'),
      table(
        ['Metric', 'Today', 'Target'],
        [
          ['Sign-ups reaching first result in 24h', '35%', '60%'],
          ['Onboarding calls per week', '40', '20']
        ]
      ),
      heading(2, 'Timeline'),
      table(
        ['Milestone', 'Date'],
        [
          ['Design review', '15 January'],
          ['Beta with 20 customers', '15 February'],
          ['General availability', '15 March']
        ]
      ),
      heading(2, 'Risks'),
      callout('warning', 'Customers with complex data may still need help. We will keep a "Book a call" option.'),
      heading(2, 'Open questions'),
      bulletList(['Do we need a sandbox workspace with sample data?', 'Who owns help center content after launch?'])
    )
  },
  {
    id: 'decision_record',
    category: 'team',
    title: 'Decision Record',
    icon: '⚖️',
    coverPhotoId: '1507925921958-8a62f3d1a50d',
    description: 'Record a decision with context, the options considered, the outcome and its consequences.',
    html: page(
      table(
        ['Field', 'Value'],
        [
          ['Status', '✅ Accepted'],
          ['Date', '24 December 2026'],
          ['Deciders', 'Engineering leads'],
          ['Supersedes', 'None']
        ]
      ),
      heading(2, 'Context'),
      paragraph(
        'Background jobs run on a single server today. Two outages this quarter came from that server running out of memory.'
      ),
      heading(2, 'Options considered'),
      table(
        ['Option', 'Pros', 'Cons'],
        [
          ['Bigger server', 'No code changes', 'Same single point of failure'],
          ['Managed queue service', 'Scales and retries for us', 'New vendor and cost'],
          ['Queue on our Redis', 'Uses what we run already', 'We own the operations']
        ]
      ),
      heading(2, 'Decision'),
      callout('highlight', 'We will run jobs on a Redis-backed queue with at least two workers.'),
      heading(2, 'Consequences'),
      bulletList([
        'Jobs must be safe to run twice, because a worker can retry a job.',
        'We add queue depth to the on-call dashboard.',
        'We revisit this if job volume grows tenfold.'
      ]),
      quote('A decision record is never edited after it is accepted. Write a new one that supersedes it.')
    )
  }
];
