import 'dotenv/config';

import { randomUUID } from 'node:crypto';
import { and, eq, inArray, isNull } from 'drizzle-orm';

import { db } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';
import {
  createKbSource,
  createKbSourceRun,
  listKbPageCitationsForLesson,
  updateKbPageCitationSettings,
  upsertKbSourceContainers,
  updateKbSourceContainerSelection
} from '@cio/db/queries/kb';
import { createCourse } from '@cio/core/services/course/course';
import { createCourseSection } from '@cio/core/services/course/section';
import { getKbPageBlocks } from '@cio/core/services/block/kb-page-block';
import { encryptKbSourceToken } from '@cio/core/services/kb-sources/crypto';
import { runKbSourceSync } from '@cio/core/services/kb-sources/sync';
import type { KbSourceConnector, KbSourceContentPart, KbSourceExternalPage } from '@cio/core/services/kb-sources/types';
import type { KbSourceMediaStore } from '@cio/core/services/kb-sources/media';

import {
  createKbPageService,
  publishKbPageService,
  updateKbPageOwnerService,
  updateKbPageService,
  deleteKbPageService,
  verifyKbPageService
} from '@api/services/kb/kb';
import { createKbPageBlockService, updateKbPageBlockLocaleService } from '@api/services/kb/blocks';
import { createKbPageCommentReplyService, createKbPageCommentThreadService } from '@api/services/kb/comments';
import { citeKbPageInLessonService, createLessonFromKbPageService } from '@api/services/kb/citations';
import { createKbSpaceService } from '@api/services/kb/spaces';
import { updateKbSiteSettingsService } from '@api/services/kb/site';
import { addMembers } from '@api/services/course/people';
import { ROLE } from '@cio/utils/constants';
import {
  ADMIN_ID,
  ADMIN_ROLE,
  assertTarget,
  createTargetSpaces,
  DANIEL_ID,
  HELP_SITE_NAME,
  HELP_SITE_PATH,
  LOCAL_DEMO,
  MAYA_ID,
  ORG_ID,
  ORG_SITE,
  PRIYA_ID,
  seedKbWelcomePage,
  SPACE,
  TUTOR_ROLE
} from './kb-demo-target';

const DAY_MS = 24 * 60 * 60 * 1000;

const cover = (photo: string) =>
  'https://images.unsplash.com/photo-' + photo + '?auto=format&fit=crop&w=2000&h=500&q=75';
const daysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

type Verify = '30d' | '90d' | '180d' | 'expired' | null;
type Extra = { type: 'video' | 'image' | 'note'; data?: Record<string, unknown>; content?: string };
interface PageSpec {
  key: string;
  space: keyof typeof SPACE;
  parent?: string;
  title: string;
  icon: string;
  photo?: string;
  html: string;
  extra?: Extra[];
  publish: boolean;
  verify: Verify;
  owner: string;
  editedDaysAgo: number;
}

const ids = new Map<string, string>();
const kbPageHref = (id: string) => '/org/' + ORG_SITE + '/kb/' + id;
const withLinks = (html: string) =>
  html.replace(/\[\[([a-zA-Z]+)\|([^\]]+)\]\]/g, (_match, key: string, text: string) => {
    const id = ids.get(key);
    if (!id) throw new Error('Link target not created yet: ' + key);

    return '<a data-kb-page-link="' + id + '" href="' + kbPageHref(id) + '">' + text + '</a>';
  });

const COMMENT_THREAD_ID = randomUUID();

const PAGES: PageSpec[] = [
  {
    key: 'createAccount',
    space: 'help',
    title: 'Create your account',
    icon: '🙋',
    photo: '1522202176988-66273c2fd55f',
    publish: true,
    verify: '90d',
    owner: MAYA_ID,
    editedDaysAgo: 12,
    html: "<p>You need an account to enroll in courses, track progress and earn certificates. It takes about a minute.</p><h2>Sign up with email</h2><ol><li>Open the academy home page and choose <strong>Sign up</strong>.</li><li>Enter your full name, email address and a password of at least eight characters.</li><li>Check your inbox for the verification email and click the link inside it within 24 hours.</li></ol><h2>Sign up with Google</h2><p>Choose <strong>Continue with Google</strong> and pick the account you want to use. We only read your name, email address and profile photo.</p><h2>Didn't get the email?</h2><p>Check your spam folder first. You can request a new verification link from the sign-in page once every five minutes.</p>"
  },
  {
    key: 'enroll',
    space: 'help',
    title: 'Enroll in a course',
    icon: '📚',
    photo: '1513258496099-48168024aec0',
    publish: true,
    verify: '90d',
    owner: MAYA_ID,
    editedDaysAgo: 9,
    html: '<p>Every course page shows its price, schedule and what you will learn before you commit.</p><h2>Free courses</h2><p>Choose <strong>Enroll now</strong>. The course appears on your dashboard right away.</p><h2>Paid courses</h2><ol><li>Choose <strong>Buy course</strong> and pay by card or PayPal.</li><li>You get a receipt by email and access starts immediately.</li><li>Cohort courses unlock lessons on the schedule shown on the course page.</li></ol><h2>Invited by your company?</h2><p>Use the invite link from your email. It enrolls you automatically, so you never see a checkout page.</p>'
  },
  {
    key: 'dashboardTour',
    space: 'help',
    title: 'Navigating your dashboard',
    icon: '🧭',
    photo: '1497366216548-37526070297c',
    publish: true,
    verify: null,
    owner: DANIEL_ID,
    editedDaysAgo: 20,
    html: '<p>Your dashboard is home base. It shows what to do next, so you never have to hunt for the right lesson.</p><h2>Continue learning</h2><p>The first card always opens the next unfinished lesson in the course you visited last.</p><h2>My courses</h2><p>Every course you are enrolled in, with a progress bar. Courses you finished move to the <strong>Completed</strong> tab.</p>',
    extra: [
      {
        type: 'image',
        data: {
          url: 'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1600&q=75',
          alt: 'A learner dashboard with progress charts',
          fit: 'contain'
        }
      },
      {
        type: 'note',
        content:
          '<h2>Notifications</h2><p>The bell in the top bar collects grades, replies to your questions and reminders for live sessions. Turn email copies on or off in <strong>Settings → Notifications</strong>.</p>'
      }
    ]
  },
  {
    key: 'gettingStarted',
    space: 'help',
    title: 'Getting started',
    icon: '🚀',
    photo: '1519389950473-47ba0277781c',
    publish: true,
    verify: '90d',
    owner: MAYA_ID,
    editedDaysAgo: 6,
    html: '<p>Welcome to the Udemy Test academy. These three guides get you from sign-up to your first lesson in under ten minutes.</p><h2>Your first ten minutes</h2><ol><li>[[createAccount|Create your account]] and verify your email.</li><li>[[enroll|Enroll in a course]], free or paid.</li><li>Learn your way around in [[dashboardTour|Navigating your dashboard]].</li></ol><h2>Need a hand?</h2><p>Search this help site or ask a question with the search box. Answers come from these pages, with links to the source.</p>'
  },
  {
    key: 'videoLessons',
    space: 'help',
    title: 'Watching video lessons',
    icon: '🎥',
    photo: '1492619375914-88005aa9e8fb',
    publish: true,
    verify: '90d',
    owner: DANIEL_ID,
    editedDaysAgo: 15,
    html: '<p>Most lessons start with a short video. The player remembers where you stopped, on any device.</p><h2>Playback speed and captions</h2><p>Use the gear icon to change speed from 0.5x to 2x. Captions are available in English for every video longer than two minutes, and you can download the transcript below the player.</p>',
    extra: [
      { type: 'video', data: { type: 'youtube', link: 'https://www.youtube.com/watch?v=aircAruvnKk' } },
      {
        type: 'note',
        content:
          '<h2>Slow connection?</h2><p>The player lowers quality automatically on slow networks. On mobile, download lessons over Wi-Fi in the app and watch them offline for up to 30 days.</p><h2>Marking a lesson complete</h2><p>A lesson is marked complete when you watch 90 percent of the video. You can also choose <strong>Mark as complete</strong> at the bottom of the lesson.</p>'
      }
    ]
  },
  {
    key: 'billing',
    space: 'help',
    title: 'Billing and refunds',
    icon: '💳',
    photo: '1554224155-6726b3ff858f',
    publish: true,
    verify: '180d',
    owner: PRIYA_ID,
    editedDaysAgo: 30,
    html: '<p>Everything about paying for courses, receipts and getting your money back.</p><h2>In this section</h2><ul><li>Our refund policy, and how to ask for a refund.</li><li>Updating the card on file for subscriptions.</li></ul><p>Receipts are emailed after every payment and are also listed in <strong>Settings → Billing</strong>.</p>'
  },
  {
    key: 'refundPolicy',
    space: 'help',
    parent: 'billing',
    title: 'Refund policy',
    icon: '↩️',
    photo: '1450101499163-c8848c66ca85',
    publish: true,
    verify: '30d',
    owner: PRIYA_ID,
    editedDaysAgo: 25,
    html: '<p>We want you to be happy with every course. If a course is not right for you, you can ask for a full refund.</p><h2>When you can get a refund</h2><p>Self-paced courses can be refunded within 14 days of purchase, as long as you have completed less than 30 percent of the lessons.</p><h2>How to ask for a refund</h2><ol><li>Go to <strong>Settings → Billing</strong>.</li><li>Find the payment and choose <strong>Request refund</strong>.</li><li>Tell us briefly why. Refunds reach your card in five to ten business days.</li></ol><h2>What cannot be refunded</h2><p>Cohort courses after the first live session, certificates you already downloaded, and gift purchases that were redeemed.</p>'
  },
  {
    key: 'paymentMethod',
    space: 'help',
    parent: 'billing',
    title: 'Update your payment method',
    icon: '🔁',
    publish: true,
    verify: null,
    owner: PRIYA_ID,
    editedDaysAgo: 48,
    html: '<p>Subscriptions renew with the card on file. To change it, open <strong>Settings → Billing</strong>, choose <strong>Payment method</strong> and enter the new card. The change applies to your next renewal.</p><h2>Failed payments</h2><p>If a renewal fails we retry three times over seven days and email you each time. Your access continues during that window.</p>'
  },
  {
    key: 'certificates',
    space: 'help',
    title: 'Download your certificate',
    icon: '🏅',
    photo: '1523050854058-8df90110c9f1',
    publish: true,
    verify: 'expired',
    owner: MAYA_ID,
    editedDaysAgo: 120,
    html: '<p>You earn a certificate when you complete every required lesson and pass the final quiz with at least 70 percent.</p><h2>Download it</h2><p>Open the course, choose the <strong>Certificate</strong> tab and select <strong>Download PDF</strong>. Your full name is printed exactly as it appears in your profile, so check it first.</p><h2>Share it</h2><p>Every certificate has a public verification link you can add to LinkedIn or a CV.</p>'
  },
  {
    key: 'signInTrouble',
    space: 'help',
    title: 'Trouble signing in',
    icon: '🔐',
    photo: '1555949963-ff9fe0c870eb',
    publish: true,
    verify: null,
    owner: DANIEL_ID,
    editedDaysAgo: 60,
    html: '<p>Most sign-in problems are fixed in under a minute.</p><h2>Forgot your password</h2><p>Choose <strong>Forgot password</strong> on the sign-in page. The reset link works for one hour. If you signed up with Google, use <strong>Continue with Google</strong> instead; there is no password to reset.</p><h2>Still locked out</h2><p>After five failed attempts your account is locked for 15 minutes. If you never verified your email, start again from [[createAccount|Create your account]].</p>'
  },
  {
    key: 'accessibility',
    space: 'help',
    title: 'Accessibility on the academy',
    icon: '♿',
    publish: false,
    verify: null,
    owner: MAYA_ID,
    editedDaysAgo: 1,
    html: '<p>Draft: we are documenting keyboard shortcuts, screen reader support and caption standards before publishing this page.</p><h2>Keyboard</h2><p>Every action in the lesson player has a keyboard shortcut. Press ? in a lesson to see them.</p>'
  },
  {
    key: 'conduct',
    space: 'members',
    title: 'Code of conduct',
    icon: '📜',
    photo: '1521737604893-d14cc237f11d',
    publish: true,
    verify: '180d',
    owner: ADMIN_ID,
    editedDaysAgo: 40,
    html: '<p>This community works because people treat each other with respect. These rules apply in discussions, live sessions and direct messages.</p><h2>Be kind and specific</h2><p>Critique work, not people. When you give feedback, say what works, then what to change.</p><h2>Do your own work</h2><p>Discuss ideas freely, but submit only work you wrote yourself. Copied submissions get a zero for that assignment on the first offence.</p><h2>Report problems</h2><p>Use the report button on any post or message. A moderator replies within one working day.</p>'
  },
  {
    key: 'assignments',
    space: 'members',
    title: 'Submitting assignments',
    icon: '📝',
    photo: '1434030216411-0b793f4b4173',
    publish: true,
    verify: '90d',
    owner: DANIEL_ID,
    editedDaysAgo: 8,
    html: '<p>Assignments are due at 23:59 in your own time zone on the date shown in the lesson.</p><h2>How to submit</h2><ol><li>Open the assignment lesson and choose <strong>Start</strong>.</li><li>Answer every question, or upload your file (PDF, DOCX or ZIP, up to 25 MB).</li><li>Choose <strong>Submit</strong>. You can resubmit until the deadline.</li></ol><h2>Late work</h2><p>Late submissions lose 10 percent per day for up to three days. Read the [[conduct|Code of conduct]] for the rules on original work.</p>'
  },
  {
    key: 'officeHours',
    space: 'members',
    title: 'Office hours schedule',
    icon: '🗓️',
    publish: true,
    verify: null,
    owner: DANIEL_ID,
    editedDaysAgo: 3,
    html: '<p>Tutors hold live office hours every week. Join from the <strong>Live sessions</strong> tab of your course.</p><ul><li><strong>Tuesday 17:00 UTC:</strong> React and JavaScript, with Daniel.</li><li><strong>Thursday 12:00 UTC:</strong> Data science and pandas, with Priya.</li><li><strong>Saturday 10:00 UTC:</strong> open questions for any course.</li></ul><p>Sessions are recorded and posted within 24 hours.</p>'
  },
  {
    key: 'grading',
    space: 'members',
    title: 'Grading policy',
    icon: '🎓',
    publish: true,
    verify: 'expired',
    owner: PRIYA_ID,
    editedDaysAgo: 140,
    html: '<p>Your final grade is the weighted average of quizzes (30 percent), assignments (50 percent) and the final project (20 percent).</p><h2>Appeals</h2><p>If you think a grade is wrong, reply to the grading comment within seven days. A second tutor reviews every appeal.</p>'
  },
  {
    key: 'escalation',
    space: 'team',
    title: 'Support escalation process',
    icon: '🎧',
    photo: '1556761175-5973dc0f32e7',
    publish: true,
    verify: '90d',
    owner: ADMIN_ID,
    editedDaysAgo: 4,
    html:
      '<p>Use this process when a learner question cannot be solved from the help site in one reply.</p><h2>Tiers</h2><ul><li><strong>Tier 1:</strong> support agents answer from the help site within <span data-kb-page-comment="' +
      COMMENT_THREAD_ID +
      '">four business hours</span>.</li><li><strong>Tier 2:</strong> a tutor takes course content questions within one business day.</li><li><strong>Tier 3:</strong> engineering handles bugs, payments and account access.</li></ul><h2>When to escalate</h2><p>Escalate refund disputes, any payment over 500 dollars, and anything mentioning a chargeback straight to Tier 3.</p>'
  },
  {
    key: 'refundSop',
    space: 'team',
    parent: 'escalation',
    title: 'Refund handling SOP',
    icon: '🧾',
    publish: true,
    verify: '30d',
    owner: PRIYA_ID,
    editedDaysAgo: 10,
    html: "<p>How support processes a refund request. The public rules live in [[refundPolicy|Refund policy]]; this page is the internal checklist.</p><ol><li>Check the purchase date and lesson completion in the admin panel.</li><li>If inside the policy, approve in Polar and reply with the saved refund macro.</li><li>If outside the policy, escalate to Tier 2 with the learner's reason.</li></ol>"
  },
  {
    key: 'tier2Checklist',
    space: 'team',
    parent: 'escalation',
    title: 'Tier 2 handoff checklist',
    icon: '✅',
    publish: false,
    verify: null,
    owner: DANIEL_ID,
    editedDaysAgo: 2,
    html: '<p>Draft. Include the learner email, course, lesson and a screenshot when you hand a ticket to Tier 2.</p>'
  },
  {
    key: 'brandVoice',
    space: 'team',
    title: 'Brand voice and tone',
    icon: '🗣️',
    photo: '1455390582262-044cdead277a',
    publish: true,
    verify: null,
    owner: MAYA_ID,
    editedDaysAgo: 75,
    html: '<p>We write like a patient teacher: clear, warm and specific.</p><h2>Do</h2><ul><li>Use short sentences and plain words.</li><li>Say what the learner can do next.</li></ul><h2>Avoid</h2><ul><li>Jargon, exclamation marks and blaming the learner.</li></ul>'
  },
  {
    key: 'tutorOnboarding',
    space: 'team',
    title: 'Onboarding new tutors',
    icon: '👋',
    photo: '1522071820081-009f0129c71c',
    publish: true,
    verify: '30d',
    owner: ADMIN_ID,
    editedDaysAgo: 14,
    html: '<p>New tutors teach their first live session in their second week. This page is the path to get there.</p><h2>Week one</h2><ul><li>Shadow two live sessions and one grading round.</li><li>Read the [[escalation|Support escalation process]] and the [[brandVoice|Brand voice and tone]] guide.</li></ul><h2>Week two</h2><p>Co-teach one session with a senior tutor, then run office hours on your own.</p>'
  },
  {
    key: 'firstWeek',
    space: 'team',
    parent: 'tutorOnboarding',
    title: 'First week checklist',
    icon: '📋',
    publish: true,
    verify: null,
    owner: DANIEL_ID,
    editedDaysAgo: 18,
    html: '<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Get added to the tutors channel</p></li><li data-type="taskItem" data-checked="true"><p>Set up your profile photo and bio</p></li><li data-type="taskItem" data-checked="false"><p>Shadow two live sessions</p></li><li data-type="taskItem" data-checked="false"><p>Grade five sample submissions with a mentor</p></li></ul>'
  },
  {
    key: 'oldDeck',
    space: 'team',
    title: 'Old tutor onboarding (2024)',
    icon: '🗂️',
    publish: true,
    verify: null,
    owner: ADMIN_ID,
    editedDaysAgo: 200,
    html: '<p>Replaced by Onboarding new tutors.</p>'
  },
  {
    key: 'supportMetrics',
    space: 'team',
    title: 'Q1 support metrics',
    icon: '📊',
    publish: false,
    verify: null,
    owner: ADMIN_ID,
    editedDaysAgo: 0,
    html: '<p>Draft for the quarterly review. First response time fell from 9 to 4 business hours. Refund requests were 2.1 percent of orders.</p>'
  }
];

const actor = (kbPageId: string) => ({ organizationId: ORG_ID, userId: ADMIN_ID, roleId: ADMIN_ROLE, kbPageId });

async function createPage(spec: PageSpec) {
  const parentId = spec.parent ? ids.get(spec.parent) : undefined;
  const created = await createKbPageService(ADMIN_ID, ADMIN_ROLE, {
    organizationId: ORG_ID,
    title: spec.title,
    content: withLinks(spec.html),
    origin: 'organization',
    spaceId: parentId ? undefined : SPACE[spec.space],
    parentId: parentId ?? null
  });
  ids.set(spec.key, created.id);

  for (const extra of spec.extra ?? []) {
    const input =
      extra.type === 'note'
        ? { type: 'note' as const, data: {}, content: withLinks(extra.content ?? '') }
        : { type: extra.type, data: extra.data ?? {} };
    await createKbPageBlockService(actor(created.id), input as never);
  }

  await updateKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, created.id, {
    icon: spec.icon,
    coverImageUrl: spec.photo ? cover(spec.photo) : null
  });

  if (spec.publish) await publishKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, created.id);
  if (spec.verify) {
    await verifyKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, created.id, {
      duration: spec.verify === 'expired' ? '90d' : spec.verify
    });
  }
  if (LOCAL_DEMO && spec.owner !== ADMIN_ID) {
    await updateKbPageOwnerService(ORG_ID, ADMIN_ID, ADMIN_ROLE, created.id, { ownerId: spec.owner });
  }

  return created.id;
}

const html = (value: string): KbSourceContentPart => ({ kind: 'html', html: value });
const confluencePage = (
  externalId: string,
  parentExternalId: string | null,
  version: string,
  title: string,
  position: number
): KbSourceExternalPage => ({
  externalId,
  containerExternalId: 'FIELD',
  parentExternalId,
  title,
  url: 'https://halden.atlassian.net/wiki/spaces/FIELD/pages/' + externalId,
  version,
  position
});

function confluenceConnector(lockoutVersion: '1' | '2'): KbSourceConnector {
  const pages = [
    confluencePage('9001', null, '4', 'Field Operations Handbook', 0),
    confluencePage('9002', '9001', '7', 'Site visit checklist', 0),
    confluencePage('9003', '9001', '3', 'Safety', 1),
    confluencePage('9004', '9003', lockoutVersion === '1' ? '11' : '12', 'Lockout/tagout procedure', 0),
    confluencePage('9005', '9001', '2', 'Equipment returns', 2),
    confluencePage('9006', '9001', '1', 'Contractor payroll (restricted)', 3)
  ];
  const bodies: Record<string, KbSourceContentPart[]> = {
    '9001': [
      html(
        '<p>How the Halden field team runs site visits, keeps people safe and handles equipment. Owned by Field Operations in Confluence.</p><h2>Sections</h2><ul><li>Site visit checklist</li><li>Safety</li><li>Equipment returns</li></ul>'
      )
    ],
    '9002': [
      html(
        '<h2>Before you leave</h2><ul><li>Confirm the visit window with the site contact.</li><li>Pack PPE: hard hat, gloves, high-visibility vest.</li><li>Charge the tablet and download the site plan.</li></ul><h2>On site</h2><p>Sign in at reception, walk the route with the site lead and photograph every meter before you touch it.</p>'
      )
    ],
    '9003': [html('<p>Safety comes before schedule. Stop work whenever something looks wrong and call your lead.</p>')],
    '9004': [
      html(
        lockoutVersion === '1'
          ? '<h2>Before you start</h2><p>Isolate every energy source and attach your personal lock and tag.</p><h2>Verify</h2><p>Test the equipment with a meter to confirm zero energy before work begins.</p><h2>Releasing</h2><p>Only the person who placed a lock may remove it.</p>'
          : '<h2>Before you start</h2><p>Isolate every energy source and attach your personal lock and tag. A second technician must confirm the isolation on the job sheet.</p><h2>Verify</h2><p>Test the equipment with a calibrated meter, then try the start button, to confirm zero energy before work begins.</p><h2>Releasing</h2><p>Only the person who placed a lock may remove it.</p>'
      )
    ],
    '9005': [
      html(
        '<p>Return tools to the depot within two working days of the visit. Log damaged equipment in the returns form with a photo.</p>'
      )
    ]
  };

  return {
    provider: 'confluence',
    listContainers: async () => [
      {
        externalId: 'FIELD',
        name: 'Field Operations',
        url: 'https://halden.atlassian.net/wiki/spaces/FIELD',
        pageCount: 6
      }
    ],
    listPages: async () => pages,
    isRestricted: async (page) => page.externalId === '9006',
    fetchContent: async (page) => bodies[page.externalId] ?? []
  };
}

const noMedia: KbSourceMediaStore = async () => ({ skipped: 'media is not stored in the demo' });

async function runSource(
  sourceId: string,
  kind: 'import' | 'sync',
  connector: KbSourceConnector,
  trigger: 'initial' | 'manual' | 'schedule'
) {
  const run = await createKbSourceRun({ sourceId, kind, trigger, triggeredBy: kind === 'import' ? ADMIN_ID : null });
  await runKbSourceSync(run!.id, { connector, storeMedia: noMedia });

  return run!.id;
}

async function prepareLocalDemo() {
  await db
    .update(schema.organizationmember)
    .set({ roleId: TUTOR_ROLE })
    .where(
      and(
        eq(schema.organizationmember.organizationId, ORG_ID),
        inArray(schema.organizationmember.profileId, [MAYA_ID, DANIEL_ID, PRIYA_ID])
      )
    );

  await db
    .update(schema.kbPage)
    .set({ spaceId: SPACE.team, slug: null })
    .where(eq(schema.kbPage.id, '8f000000-2000-4000-8000-000000000005'));
  await db.update(schema.kbSpace).set({ name: 'Team handbook', icon: '📘' }).where(eq(schema.kbSpace.id, SPACE.team));
}

const ACADEMY_LESSONS = [
  ['refundPolicy', 'Refunds, step by step'],
  ['videoLessons', 'Helping learners with video playback'],
  ['escalation', 'When and how to escalate']
] as const;

async function createSupportAcademy(kbPageIds: Map<string, string>) {
  const courseSlug = LOCAL_DEMO ? 'customer-support-academy' : 'customer-support-academy-' + ORG_SITE;
  const { course } = await createCourse(ADMIN_ID, {
    title: 'Customer Support Academy',
    description: 'Train new support agents on our policies, tools and tone, written from the Knowledge Base.',
    type: 'SELF_PACED',
    organizationId: ORG_ID
  } as never);
  await db
    .update(schema.course)
    .set({
      isPublished: true,
      slug: courseSlug,
      bannerImage: cover('1521737604893-d14cc237f11d'),
      logo: cover('1521737604893-d14cc237f11d')
    })
    .where(eq(schema.course.id, course.id));
  const section = await createCourseSection(course.id, { title: 'Week 1: Foundations', courseId: course.id, order: 1 });

  for (const [key, title] of ACADEMY_LESSONS) {
    const kbPageId = kbPageIds.get(key);
    if (!kbPageId) continue;

    await createLessonFromKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, kbPageId, {
      courseId: course.id,
      sectionId: section.id,
      title
    });
  }

  return { course, section };
}

async function findRefundLesson() {
  const [refundLesson] = await db
    .select({ id: schema.lesson.id, courseId: schema.lesson.courseId })
    .from(schema.lesson)
    .innerJoin(schema.kbPageCitation, eq(schema.kbPageCitation.lessonId, schema.lesson.id))
    .where(and(eq(schema.kbPageCitation.organizationId, ORG_ID), eq(schema.lesson.title, ACADEMY_LESSONS[0][1])))
    .limit(1);

  return refundLesson;
}

async function ensureSupportAcademy() {
  if (await findRefundLesson()) return;

  const titleKeys = new Map(PAGES.map((spec) => [spec.title, spec.key]));
  const kbPages = await db
    .select({ id: schema.kbPage.id, title: schema.kbPage.title })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, ORG_ID),
        inArray(schema.kbPage.title, [...titleKeys.keys()]),
        isNull(schema.kbPage.deletedAt)
      )
    );
  const kbPageIds = new Map(kbPages.map((kbPage) => [titleKeys.get(kbPage.title)!, kbPage.id]));
  await createSupportAcademy(kbPageIds);
}

const DEMO_STUDENT_ID = '9a000000-9000-4000-8000-000000000023';

/**
 * Enrolls the seeded student Amelia Thomas in the Customer Support Academy through the dashboard's add-people
 * service, so she gets the course grant that My Learning lists. Rerunning repairs a membership without a grant.
 * Skipped when she is not a member of the target organization.
 */
async function enrollDemoStudent() {
  const refundLesson = await findRefundLesson();
  if (!refundLesson?.courseId) return;

  const [orgMember] = await db
    .select({ id: schema.organizationmember.id })
    .from(schema.organizationmember)
    .where(
      and(
        eq(schema.organizationmember.organizationId, ORG_ID),
        eq(schema.organizationmember.profileId, DEMO_STUDENT_ID)
      )
    )
    .limit(1);
  if (!orgMember) return;

  await addMembers(
    refundLesson.courseId,
    [{ profileId: DEMO_STUDENT_ID, roleId: ROLE.STUDENT }],
    'dashboard',
    { actorProfileId: ADMIN_ID },
    { sendEmail: false }
  );
  console.log('  demo student enrolled in', refundLesson.courseId);
}

const GO_DEEPER_READING = [
  {
    title: 'Refund policy',
    isRequired: true,
    anchorBlockId: 'what-can-be-refunded',
    note: 'The exact refund windows. Quote them to learners word for word.'
  },
  {
    title: 'Payment methods',
    isRequired: false,
    anchorBlockId: 'how-long-a-refund-takes-to-arrive',
    note: 'Why arrival times differ between cards and wallets.'
  },
  {
    title: 'Refund handling SOP',
    isRequired: true,
    anchorBlockId: null,
    note: 'The checklist support follows once a learner asks.'
  }
] as const;

async function seedGoDeeperReading() {
  const refundLesson = await findRefundLesson();
  if (!refundLesson?.courseId) return;

  const titles = GO_DEEPER_READING.map((reading) => reading.title);
  const kbPages = await db
    .select({ id: schema.kbPage.id, title: schema.kbPage.title })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, ORG_ID),
        inArray(schema.kbPage.title, titles),
        isNull(schema.kbPage.deletedAt)
      )
    );

  const citations = await listKbPageCitationsForLesson(refundLesson.id);

  for (const [sortOrder, { title, ...reading }] of GO_DEEPER_READING.entries()) {
    const kbPage = kbPages.find((page) => page.title === title);
    if (!kbPage) continue;

    const settings = { ...reading, sortOrder };
    const citation = citations.find((existing) => existing.kbPageId === kbPage.id);
    if (citation) {
      await updateKbPageCitationSettings(citation.id, refundLesson.id, settings);
      continue;
    }

    await citeKbPageInLessonService(refundLesson.courseId, refundLesson.id, ADMIN_ID, kbPage.id, settings);
  }
  console.log('  go deeper reading on', refundLesson.id);
}

async function main() {
  if (!LOCAL_DEMO) await assertTarget();

  const existing = await db
    .select({ id: schema.kbPage.id })
    .from(schema.kbPage)
    .where(
      and(
        eq(schema.kbPage.organizationId, ORG_ID),
        eq(schema.kbPage.title, 'Getting started'),
        isNull(schema.kbPage.deletedAt)
      )
    );
  if (existing.length) {
    await seedKbWelcomePage();
    console.log('KB demo content already seeded');
    await ensureSupportAcademy();
    await seedGoDeeperReading();
    await enrollDemoStudent();
    return;
  }

  if (LOCAL_DEMO) {
    await prepareLocalDemo();
  } else {
    await createTargetSpaces();
  }
  await seedKbWelcomePage();

  for (const spec of PAGES) {
    await createPage(spec);
    console.log('  page', spec.title);
  }

  const gettingStartedId = ids.get('gettingStarted')!;
  for (const [sortOrder, key] of ['createAccount', 'enroll', 'dashboardTour'].entries()) {
    await updateKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, ids.get(key)!, { parentId: gettingStartedId, sortOrder });
  }

  await deleteKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, ids.get('oldDeck')!);

  if (LOCAL_DEMO) {
    const escalationId = ids.get('escalation')!;
    await createKbPageCommentThreadService(ORG_ID, MAYA_ID, TUTOR_ROLE, escalationId, {
      threadId: COMMENT_THREAD_ID,
      anchor: { version: 1, threadId: COMMENT_THREAD_ID, quotedText: 'four business hours' },
      body: 'Should this be two hours during launch weeks? We promised faster replies in the React launch email.'
    } as never);
    await createKbPageCommentReplyService(ORG_ID, ADMIN_ID, ADMIN_ROLE, escalationId, COMMENT_THREAD_ID, {
      body: "Good catch. Let's keep four as the standard and add a launch-week note under Tier 1."
    } as never);
  }

  const { course, section } = await createSupportAcademy(ids);

  const encrypted = encryptKbSourceToken('demo-token-not-used');
  const source = await createKbSource({
    organizationId: ORG_ID,
    provider: 'confluence',
    accountName: 'halden.atlassian.net',
    accountUrl: 'https://halden.atlassian.net',
    externalAccountId: 'demo-cloud-id',
    accessTokenEncrypted: encrypted,
    createdBy: ADMIN_ID
  });
  const fieldSpace = await createKbSpaceService(ORG_ID, ADMIN_ID, ADMIN_ROLE, {
    name: 'Field Operations',
    icon: '🛠️',
    visibility: 'team'
  } as never);
  await upsertKbSourceContainers(source.id, [
    {
      externalId: 'FIELD',
      name: 'Field Operations',
      externalUrl: 'https://halden.atlassian.net/wiki/spaces/FIELD',
      pageCount: 6
    },
    { externalId: 'HR', name: 'People & HR', externalUrl: 'https://halden.atlassian.net/wiki/spaces/HR', pageCount: 14 }
  ]);
  await updateKbSourceContainerSelection(source.id, [
    { externalId: 'FIELD', isSynced: true, targetSpaceId: (fieldSpace as { id: string }).id },
    { externalId: 'HR', isSynced: false, targetSpaceId: null }
  ]);
  await runSource(source.id, 'import', confluenceConnector('1'), 'initial');
  await runSource(source.id, 'sync', confluenceConnector('1'), 'schedule');

  const [lockout] = await db
    .select({ id: schema.kbPageSource.kbPageId })
    .from(schema.kbPageSource)
    .where(and(eq(schema.kbPageSource.sourceId, source.id), eq(schema.kbPageSource.externalId, '9004')));
  const [lockoutLesson] = await createLessonFromKbPageService(ORG_ID, ADMIN_ID, ADMIN_ROLE, lockout!.id, {
    courseId: course.id,
    sectionId: section.id,
    title: 'Field safety basics'
  }).then((value) => [value]);
  void lockoutLesson;
  await runSource(source.id, 'sync', confluenceConnector('2'), 'schedule');

  const syncedIcons: Record<string, string> = { '9001': '🛠️', '9002': '🧰', '9003': '🦺', '9004': '🔒', '9005': '📦' };
  const syncedRows = await db
    .select({ kbPageId: schema.kbPageSource.kbPageId, externalId: schema.kbPageSource.externalId })
    .from(schema.kbPageSource)
    .where(eq(schema.kbPageSource.sourceId, source.id));
  for (const row of syncedRows) {
    await db
      .update(schema.kbPage)
      .set({ icon: syncedIcons[row.externalId] ?? null })
      .where(eq(schema.kbPage.id, row.kbPageId));
  }

  const runs = await db
    .select({ id: schema.kbSourceRun.id })
    .from(schema.kbSourceRun)
    .where(eq(schema.kbSourceRun.sourceId, source.id))
    .orderBy(schema.kbSourceRun.createdAt);
  const runAges = [3, 2, 0.1];
  for (const [index, run] of runs.entries()) {
    const startedAt = daysAgo(runAges[index] ?? 0);
    const finishedAt = new Date(new Date(startedAt).getTime() + 40_000).toISOString();
    await db
      .update(schema.kbSourceRun)
      .set({ createdAt: startedAt, startedAt, finishedAt })
      .where(eq(schema.kbSourceRun.id, run.id));
  }
  await db
    .update(schema.kbSource)
    .set({ createdAt: daysAgo(3), lastSyncedAt: daysAgo(0.1) })
    .where(eq(schema.kbSource.id, source.id));

  const refundId = ids.get('refundPolicy')!;
  const refundBlocks = await getKbPageBlocks(refundId);
  const refundNote = refundBlocks.find((block) => block.type === 'note')!;
  const refundHtml = (refundNote.contents.en ?? '').replace(
    'Self-paced courses can be refunded within 14 days of purchase, as long as you have completed less than 30 percent of the lessons.',
    'Self-paced courses can be refunded within 30 days of purchase, as long as you have completed less than half of the lessons.'
  );
  await updateKbPageBlockLocaleService(
    LOCAL_DEMO ? { ...actor(refundId), userId: PRIYA_ID, roleId: TUTOR_ROLE } : actor(refundId),
    refundNote.id,
    'en',
    {
      content: refundHtml,
      expectedVersion: refundNote.version
    }
  );

  await updateKbSiteSettingsService(ORG_ID, {
    layout: 'hub',
    theme: null,
    accent: '#4f46e5',
    breadcrumbs: 'auto',
    home: {
      hero: 'image',
      silkPreset: 'accent',
      heroImage: '1497366216548-37526070297c',
      colorfulTopics: true,
      greeting: true,
      popularSearches: ['refund', 'certificate', 'reset password', 'office hours'],
      supportUrl: 'mailto:support@udemytest.dev'
    },
    address: { path: HELP_SITE_PATH, name: HELP_SITE_NAME },
    features: { askAi: true, relatedCourses: true, showUpdated: true, searchIndexing: true }
  });

  const feedbackRows = [
    ['refundPolicy', 18, 3],
    ['gettingStarted', 25, 2],
    ['createAccount', 12, 1],
    ['signInTrouble', 9, 6],
    ['videoLessons', 14, 2]
  ] as const;
  for (const [key, helpful, notHelpful] of feedbackRows) {
    const kbPageId = ids.get(key)!;
    const rows = [
      ...Array.from({ length: helpful }, () => ({ kbPageId, visitorKey: randomUUID(), helpful: true })),
      ...Array.from({ length: notHelpful }, () => ({ kbPageId, visitorKey: randomUUID(), helpful: false }))
    ];
    await db.insert(schema.kbPageFeedback).values(rows);
  }

  const viewRows = [
    ['gettingStarted', 140],
    ['refundPolicy', 120],
    ['signInTrouble', 95],
    ['createAccount', 80],
    ['certificates', 60],
    ['enroll', 45]
  ] as const;
  for (const [key, views] of viewRows) {
    for (let day = 1; day <= 7; day++) {
      await db.insert(schema.analyticsKbPageDaily).values({
        kbPageId: ids.get(key)!,
        orgId: ORG_ID,
        date: daysAgo(day).slice(0, 10),
        views: Math.round(views / 7 + day),
        uniqueVisitors: Math.round(views / 10)
      });
    }
  }

  for (const spec of PAGES) {
    const kbPageId = ids.get(spec.key)!;
    if (spec.key === 'refundPolicy') continue;
    const updatedAt = daysAgo(spec.editedDaysAgo + 0.1);
    const patch: Partial<typeof schema.kbPage.$inferInsert> = {
      updatedAt,
      createdAt: daysAgo(spec.editedDaysAgo + 30)
    };
    if (spec.verify === 'expired') {
      patch.verifiedAt = daysAgo(110);
      patch.verifiedUntil = daysAgo(20);
    } else if (spec.verify) {
      patch.verifiedAt = daysAgo(Math.min(spec.editedDaysAgo, 5));
    }
    await db.update(schema.kbPage).set(patch).where(eq(schema.kbPage.id, kbPageId));
  }

  await seedGoDeeperReading();
  await enrollDemoStudent();

  console.log('KB demo seeded:', ids.size, 'pages, source', source.id, 'course', course.id);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
