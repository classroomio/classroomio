import { bulletList, callout, checklist, heading, numberedList, page, paragraph, table, tableOfContents } from './html';
import type { HelpCenterTemplateId } from './ids';
import type { KbBuiltInTemplateDefinition } from './types';

export const HELP_CENTER_TEMPLATES: KbBuiltInTemplateDefinition<HelpCenterTemplateId>[] = [
  {
    id: 'help_article',
    category: 'help_center',
    title: 'Help Article',
    icon: '💡',
    coverPhotoId: '1586953208448-b95a79798f07',
    description: 'One customer question answered well: a short answer, the steps, and what to do if it fails.',
    html: page(
      callout(
        'tip',
        'Answer the question in the first sentence. Customers scan: put the answer before the background.'
      ),
      heading(2, 'Reset your password'),
      paragraph(
        'You can reset your password from the sign-in page in under a minute. You do not need to contact support.'
      ),
      heading(2, 'Steps'),
      numberedList([
        'Go to the sign-in page and choose <strong>Forgot password?</strong>',
        'Enter the email you use to sign in.',
        'Open the email from us and choose <strong>Reset password</strong>. The link works for 1 hour.',
        'Enter a new password with at least 8 characters.'
      ]),
      callout('info', 'Signed in with Google or Microsoft? Reset your password with that provider instead.'),
      heading(2, 'Did not get the email?'),
      bulletList([
        'Check your spam or promotions folder.',
        'Make sure you typed the address you signed up with.',
        'Wait 5 minutes, then request a new link. Older links stop working.'
      ]),
      heading(2, 'Related articles'),
      bulletList(['Change your email address', 'Turn on two-factor authentication', 'Sign in with single sign-on'])
    )
  },
  {
    id: 'how_to_guide',
    category: 'help_center',
    title: 'How-to Guide',
    icon: '🧭',
    coverPhotoId: '1434030216411-0b793f4b4173',
    description: 'Step-by-step instructions for one task, with prerequisites, expected results and tips.',
    html: page(
      paragraph(
        'This guide shows you how to <strong>export your data to a spreadsheet</strong>. It takes about 3 minutes.'
      ),
      heading(2, 'Before you begin'),
      checklist(['You are signed in as an admin or editor', 'You know which date range you want to export']),
      tableOfContents(),
      heading(2, 'Step 1: Open the export screen'),
      paragraph('Go to <strong>Reports</strong> and choose <strong>Export</strong> in the top-right corner.'),
      heading(2, 'Step 2: Choose what to export'),
      table(
        ['Option', 'Includes', 'Best for'],
        [
          ['Summary', 'Totals per day', 'Sharing with leadership'],
          ['Detailed', 'Every row', 'Analysis in a spreadsheet'],
          ['Custom', 'Columns you pick', 'Importing into another tool']
        ]
      ),
      heading(2, 'Step 3: Download the file'),
      paragraph('Choose <strong>Download CSV</strong>. Large exports are emailed to you when they are ready.'),
      callout('tip', 'Schedule the export to run every Monday so the file is waiting for you.'),
      heading(2, 'What happens next'),
      paragraph('The file opens in Excel, Google Sheets or Numbers. Dates use your workspace time zone.'),
      callout('warning', 'Exports include personal data. Store the file securely and delete it when you are done.')
    )
  },
  {
    id: 'refund_policy',
    category: 'help_center',
    title: 'Refund & Cancellation Policy',
    icon: '🧾',
    coverPhotoId: '1554224155-6726b3ff858f',
    description: 'A clear policy page: who qualifies, time limits, how to request a refund and processing times.',
    html: page(
      callout('important', 'Have your policy reviewed by whoever owns legal and finance before you publish it.'),
      paragraph('<em>Last updated: 24 December 2026</em>'),
      paragraph(
        'We want you to be happy with your purchase. If it is not right for you, this page explains how to cancel and when you can get your money back.'
      ),
      tableOfContents(),
      heading(2, 'Who can get a refund'),
      table(
        ['Purchase', 'Refund window', 'Refund amount'],
        [
          ['Monthly subscription', '14 days from the first payment', 'Full'],
          ['Annual subscription', '30 days from payment', 'Full, then pro-rated'],
          ['One-time course', '14 days, if under 30% completed', 'Full'],
          ['Gift cards', 'Not refundable', 'None']
        ]
      ),
      heading(2, 'How to cancel'),
      numberedList([
        'Go to <strong>Account → Billing</strong>.',
        'Choose <strong>Cancel subscription</strong>.',
        'Your access continues until the end of the period you paid for.'
      ]),
      heading(2, 'How to request a refund'),
      paragraph(
        'Email <strong>billing@example.com</strong> from the address on your account with your order number and the reason.'
      ),
      heading(2, 'Processing time'),
      bulletList([
        'We reply within 2 business days.',
        'Approved refunds go back to the original payment method within 5 to 10 business days.'
      ]),
      callout('info', 'Your rights under local consumer law are not affected by this policy.')
    )
  },
  {
    id: 'contact_support',
    category: 'help_center',
    title: 'Contact Support & SLAs',
    icon: '🎧',
    coverPhotoId: '1556761175-5973dc0f32e7',
    description: 'How customers reach you, support hours, response times by plan, and what to include.',
    html: page(
      paragraph('We are here to help. Pick the channel that fits how urgent your question is.'),
      table(
        ['Channel', 'Best for', 'Available'],
        [
          ['Live chat', 'Quick questions', 'Mon to Fri, 08:00 to 18:00 WAT'],
          ['Email', 'Anything that needs detail or files', '24/7, answered in business hours'],
          ['Phone', 'Urgent outages (Enterprise)', '24/7']
        ]
      ),
      heading(2, 'Response times'),
      table(
        ['Priority', 'Example', 'Pro', 'Enterprise'],
        [
          ['Urgent', 'Nobody can sign in', '4 hours', '1 hour'],
          ['High', 'A key feature is broken', '8 hours', '4 hours'],
          ['Normal', 'A question or a small bug', '1 business day', '8 hours']
        ]
      ),
      heading(2, 'Help us help you faster'),
      checklist([
        'The email address of the affected account',
        'What you expected, and what happened instead',
        'Steps to reproduce it',
        'A screenshot or screen recording'
      ]),
      callout(
        'tip',
        'Check the status page first. If there is an incident, we post updates there before anywhere else.'
      )
    )
  },
  {
    id: 'help_center_collection',
    category: 'help_center',
    title: 'Help Center Collection',
    icon: '🗂️',
    coverPhotoId: '1497366216548-37526070297c',
    description: 'A ready-made help center section with articles for getting started, accounts and billing.',
    html: page(
      paragraph('Find answers fast. Browse a topic below or search the help center.'),
      table(
        ['Topic', 'What you will find'],
        [
          ['🚀 Getting started', 'Set up your account and learn the basics'],
          ['👤 Account & profile', 'Sign-in, passwords and notifications'],
          ['💳 Billing & plans', 'Invoices, upgrades and cancellations']
        ]
      ),
      callout('info', 'Publish this collection to your help site to give customers a home page for self-service.')
    ),
    children: [
      {
        title: 'Getting started',
        icon: '🚀',
        html: page(
          paragraph('New here? These three steps get you set up.'),
          numberedList([
            'Complete your profile with your name and photo.',
            'Turn on the notifications you want under <strong>Profile → Notifications</strong>.',
            'Take the 2-minute product tour from the <strong>Help</strong> menu.'
          ]),
          callout('tip', 'Bookmark this help center: every page has a search bar at the top.')
        )
      },
      {
        title: 'Account & profile',
        icon: '👤',
        html: page(
          heading(3, 'Change your name or photo'),
          paragraph('Open <strong>Profile</strong>, edit the field and choose <strong>Save</strong>.'),
          heading(3, 'Turn on two-factor authentication'),
          numberedList([
            'Go to <strong>Profile → Security</strong>.',
            'Choose <strong>Enable 2FA</strong> and scan the QR code with an authenticator app.',
            'Enter the 6-digit code and save your backup codes somewhere safe.'
          ]),
          callout('warning', 'Lost your device and your backup codes? Contact support to verify your identity.')
        )
      },
      {
        title: 'Billing & plans',
        icon: '💳',
        html: page(
          table(
            ['Task', 'Where'],
            [
              ['Download an invoice', 'Account → Billing → Invoices'],
              ['Change plan', 'Account → Billing → Change plan'],
              ['Update card details', 'Account → Billing → Payment method']
            ]
          ),
          paragraph('Upgrades take effect immediately and are pro-rated. Downgrades apply at your next renewal.'),
          callout('info', 'Need a purchase order or a custom invoice? Email billing@example.com.')
        )
      }
    ]
  }
];
