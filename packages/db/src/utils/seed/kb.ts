import {
  and,
  block,
  blockLocale,
  blockPlacement,
  db,
  eq,
  inArray,
  isNull,
  notInArray,
  kbPage,
  kbPageFavorite,
  kbPageShare,
  kbSpace
} from '@db/drizzle';
import type { TNewKbPage, TNewKbPageFavorite, TNewKbPageShare, TNewKbSpace } from '@db/types';

interface SeedKbPagesArgs {
  testOrgId: string;
  adminUserId: string;
  studentUserId: string;
  mvcCourseId: string;
  reactCourseId: string;
}

// ---------- Stable page IDs (udemy-test demo workspace) ----------

const KB_PAGE_IDS = {
  // Private tree (admin) — default personal starter concept
  personalRoot: '8f000000-1000-4000-8000-000000000001',
  personalWeekGoals: '8f000000-1000-4000-8000-000000000002',
  personalMvcPrep: '8f000000-1000-4000-8000-000000000003',

  // Workspace tree (admin, team visibility) — default org starter concept
  orgPlaybookRoot: '8f000000-2000-4000-8000-000000000001',
  orgWeeklyReview: '8f000000-2000-4000-8000-000000000002',
  orgFeedbackThemes: '8f000000-2000-4000-8000-000000000003',
  orgActionItems: '8f000000-2000-4000-8000-000000000004',

  // Workspace flat (admin, team) — linked to React course
  reactLaunch: '8f000000-2000-4000-8000-000000000005',

  // Shared tree (student owned, shared with admin)
  sharedRoot: '8f000000-3000-4000-8000-000000000001',
  sharedMvcHomework: '8f000000-3000-4000-8000-000000000002',
  sharedQuizTopics: '8f000000-3000-4000-8000-000000000003',

  // Org templates (templates page)
  personalTemplate: '8f000000-4000-4000-8000-000000000001',
  teamTemplate: '8f000000-4000-4000-8000-000000000002'
} as const;

const KB_SPACE_IDS = {
  team: '8f000000-5000-4000-8000-000000000001',
  help: '8f000000-5000-4000-8000-000000000002',
  members: '8f000000-5000-4000-8000-000000000003'
} as const;

const SEED_KB_PAGE_IDS = Object.values(KB_PAGE_IDS);

const DAY_MS = 24 * 60 * 60 * 1000;

function buildKbSpaces(testOrgId: string, adminUserId: string): TNewKbSpace[] {
  return [
    {
      id: KB_SPACE_IDS.team,
      organizationId: testOrgId,
      name: 'Team',
      slug: 'team',
      icon: '👥',
      visibility: 'team',
      sortOrder: 0
    },
    {
      id: KB_SPACE_IDS.help,
      organizationId: testOrgId,
      name: 'Help center',
      slug: 'help-center',
      icon: '🌐',
      visibility: 'anyone',
      sortOrder: 1
    },
    {
      id: KB_SPACE_IDS.members,
      organizationId: testOrgId,
      name: 'Student handbook',
      slug: 'student-handbook',
      icon: '🎓',
      visibility: 'members',
      sortOrder: 2
    }
  ].map((space) => ({ ...space, createdBy: adminUserId }) as TNewKbSpace);
}

/**
 * Puts organization pages in spaces with a mix of states for the demo: published and draft pages, a verified page
 * and one whose verification ran out, so All pages, Drafts and Needs review all have rows.
 */
function placeKbPagesInSpaces(kbPages: TNewKbPage[]): TNewKbPage[] {
  const now = Date.now();
  const placements: Partial<Record<string, Partial<TNewKbPage>>> = {
    [KB_PAGE_IDS.orgPlaybookRoot]: {
      spaceId: KB_SPACE_IDS.team,
      status: 'published',
      verifiedAt: new Date(now - 100 * DAY_MS).toISOString(),
      verifiedUntil: new Date(now - 10 * DAY_MS).toISOString()
    },
    [KB_PAGE_IDS.orgWeeklyReview]: {
      spaceId: KB_SPACE_IDS.team,
      status: 'published',
      verifiedAt: new Date(now - 5 * DAY_MS).toISOString(),
      verifiedUntil: new Date(now + 85 * DAY_MS).toISOString()
    },
    [KB_PAGE_IDS.orgFeedbackThemes]: { spaceId: KB_SPACE_IDS.team, status: 'published' },
    [KB_PAGE_IDS.orgActionItems]: { spaceId: KB_SPACE_IDS.team, status: 'draft' },
    [KB_PAGE_IDS.reactLaunch]: { spaceId: KB_SPACE_IDS.help, status: 'published', slug: 'react-course-launch' }
  };

  return kbPages.map((page) => {
    const placement = page.id ? placements[page.id] : undefined;
    if (!placement) return { ...page, status: page.status ?? 'published' };

    const verifiedBy = placement.verifiedAt ? page.ownerId : null;

    return { ...page, ...placement, verifiedBy };
  });
}

const NON_TEMPLATE_SEED_KB_PAGE_IDS = SEED_KB_PAGE_IDS.filter(
  (id) => id !== KB_PAGE_IDS.personalTemplate && id !== KB_PAGE_IDS.teamTemplate
);

const FAVORITE_KB_PAGE_IDS = [
  KB_PAGE_IDS.personalMvcPrep,
  KB_PAGE_IDS.reactLaunch,
  KB_PAGE_IDS.sharedQuizTopics,
  KB_PAGE_IDS.orgActionItems
] as const;

function kbPageContent(paragraphs: string[]) {
  return paragraphs.map((text) => `<p>${text}</p>`).join('');
}

function plainText(paragraphs: string[]) {
  return paragraphs.join(' ');
}

function buildKbPages({
  testOrgId,
  adminUserId,
  studentUserId,
  mvcCourseId,
  reactCourseId
}: SeedKbPagesArgs): TNewKbPage[] {
  const now = new Date().toISOString();

  return [
    // --- Private: 3-level nested personal starter ---
    {
      id: KB_PAGE_IDS.personalRoot,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'My workspace',
      content: kbPageContent([
        'Welcome to your personal pages area. Use this page to capture ideas, todos, and scratch work.',
        'This is the default personal starter page — a simple hub you can branch from.'
      ]),
      plainText: plainText([
        'Welcome to your personal pages area. Use this page to capture ideas, todos, and scratch work.',
        'This is the default personal starter page — a simple hub you can branch from.'
      ]),
      visibility: 'private',
      parentId: null,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.personalWeekGoals,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Week goals',
      content: kbPageContent([
        'Ship the MVC lab walkthrough.',
        'Review student submissions for the React cohort.',
        'Prep slides for the pandas intro session.'
      ]),
      plainText: plainText([
        'Ship the MVC lab walkthrough.',
        'Review student submissions for the React cohort.',
        'Prep slides for the pandas intro session.'
      ]),
      visibility: 'private',
      parentId: KB_PAGE_IDS.personalRoot,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.personalMvcPrep,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'MVC lab prep',
      content: kbPageContent([
        'Outline controller responsibilities and route naming conventions.',
        'Link demo repo and highlight the three starter exercises.',
        'Reminder: walk through the Getting started with MVC course structure first.'
      ]),
      plainText: plainText([
        'Outline controller responsibilities and route naming conventions.',
        'Link demo repo and highlight the three starter exercises.',
        'Reminder: walk through the Getting started with MVC course structure first.'
      ]),
      visibility: 'private',
      courseId: mvcCourseId,
      parentId: KB_PAGE_IDS.personalWeekGoals,
      sortOrder: 0,
      updatedAt: now
    },

    // --- Workspace: 4-level nested org playbook ---
    {
      id: KB_PAGE_IDS.orgPlaybookRoot,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Instructor playbook',
      content: kbPageContent([
        'Shared team playbook for Udemy Test instructors.',
        'This is the default organization starter — a living page for how we run courses.'
      ]),
      plainText: plainText([
        'Shared team playbook for Udemy Test instructors.',
        'This is the default organization starter — a living page for how we run courses.'
      ]),
      visibility: 'team',
      parentId: null,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.orgWeeklyReview,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Weekly review checklist',
      content: kbPageContent([
        'Review course completion rates across MVC, React, and Pandas tracks.',
        'Scan community threads for unanswered questions.',
        'Update office hours calendar.'
      ]),
      plainText: plainText([
        'Review course completion rates across MVC, React, and Pandas tracks.',
        'Scan community threads for unanswered questions.',
        'Update office hours calendar.'
      ]),
      visibility: 'team',
      parentId: KB_PAGE_IDS.orgPlaybookRoot,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.orgFeedbackThemes,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Student feedback themes',
      content: kbPageContent([
        'Learners want more hands-on labs in week two.',
        'Several students asked for slower pacing on React hooks.',
        'Positive signal: pandas cheat sheet downloads are up.'
      ]),
      plainText: plainText([
        'Learners want more hands-on labs in week two.',
        'Several students asked for slower pacing on React hooks.',
        'Positive signal: pandas cheat sheet downloads are up.'
      ]),
      visibility: 'team',
      parentId: KB_PAGE_IDS.orgWeeklyReview,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.orgActionItems,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Q1 action items',
      content: kbPageContent([
        'Add a bonus React hooks recap lesson.',
        'Publish MVC troubleshooting FAQ.',
        'Schedule co-teaching session for pandas capstone.'
      ]),
      plainText: plainText([
        'Add a bonus React hooks recap lesson.',
        'Publish MVC troubleshooting FAQ.',
        'Schedule co-teaching session for pandas capstone.'
      ]),
      visibility: 'team',
      parentId: KB_PAGE_IDS.orgFeedbackThemes,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.reactLaunch,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'React course launch',
      content: kbPageContent([
        'Launch checklist for Modern Web Development with React.',
        'Landing page copy draft, email announcement, and cohort kickoff agenda.'
      ]),
      plainText: plainText([
        'Launch checklist for Modern Web Development with React.',
        'Landing page copy draft, email announcement, and cohort kickoff agenda.'
      ]),
      visibility: 'team',
      courseId: reactCourseId,
      parentId: null,
      sortOrder: 1,
      updatedAt: now
    },

    // --- Shared with admin: student-owned private pages ---
    {
      id: KB_PAGE_IDS.sharedRoot,
      organizationId: testOrgId,
      ownerId: studentUserId,
      title: 'Study group pages',
      content: kbPageContent([
        'Pages from our weekly study group (John Doe).',
        'Shared with the instructor for feedback on our learning plan.'
      ]),
      plainText: plainText([
        'Pages from our weekly study group (John Doe).',
        'Shared with the instructor for feedback on our learning plan.'
      ]),
      visibility: 'private',
      parentId: null,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.sharedMvcHomework,
      organizationId: testOrgId,
      ownerId: studentUserId,
      title: 'MVC homework outline',
      content: kbPageContent([
        'Problem set 1: routing and controllers.',
        'Open questions on dependency injection patterns.'
      ]),
      plainText: plainText([
        'Problem set 1: routing and controllers.',
        'Open questions on dependency injection patterns.'
      ]),
      visibility: 'private',
      courseId: mvcCourseId,
      parentId: KB_PAGE_IDS.sharedRoot,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.sharedQuizTopics,
      organizationId: testOrgId,
      ownerId: studentUserId,
      title: 'Practice quiz topics',
      content: kbPageContent([
        'MVC request lifecycle, view models, and partial views.',
        'Need help distinguishing service layer vs repository layer.'
      ]),
      plainText: plainText([
        'MVC request lifecycle, view models, and partial views.',
        'Need help distinguishing service layer vs repository layer.'
      ]),
      visibility: 'private',
      parentId: KB_PAGE_IDS.sharedMvcHomework,
      sortOrder: 0,
      updatedAt: now
    },

    // --- Templates (shown on Templates page, not sidebar) ---
    {
      id: KB_PAGE_IDS.personalTemplate,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Personal journal',
      content: kbPageContent([
        'Date:',
        'What went well today?',
        'What should I focus on tomorrow?',
        'Pages & reflections:'
      ]),
      plainText: plainText([
        'Date:',
        'What went well today?',
        'What should I focus on tomorrow?',
        'Pages & reflections:'
      ]),
      visibility: 'private',
      isTemplate: true,
      parentId: null,
      sortOrder: 0,
      updatedAt: now
    },
    {
      id: KB_PAGE_IDS.teamTemplate,
      organizationId: testOrgId,
      ownerId: adminUserId,
      title: 'Team meeting notes',
      content: kbPageContent(['Attendees:', 'Agenda:', 'Discussion pages:', 'Action items (owner / due date):']),
      plainText: plainText(['Attendees:', 'Agenda:', 'Discussion pages:', 'Action items (owner / due date):']),
      visibility: 'team',
      isTemplate: true,
      parentId: null,
      sortOrder: 0,
      updatedAt: now
    }
  ];
}

const DEMO_ARTICLES: Partial<Record<keyof typeof KB_PAGE_IDS, string>> = {
  orgPlaybookRoot:
    "<h2>Why this playbook exists</h2><p>Every instructor at our academy runs a slightly different classroom. This page is the shared baseline: <strong>what good looks like</strong> before, during and after a cohort, so new tutors ramp up in days instead of weeks.</p><blockquote><p>Teach the way you wish someone had taught you: clear goals, small steps, fast feedback.</p></blockquote><h2>Before you launch</h2><ul><li>Write three learning outcomes a student could state in one sentence.</li><li>Record a two minute welcome video and pin it to the news feed.</li><li>Check every lesson on a phone, since more than half of our students learn on mobile.</li><li>Schedule the first live session at least a week out so people can plan.</li></ul><h2>Running the cohort</h2><p>Keep a steady weekly rhythm. Students who see the same pattern every week finish at nearly twice the rate of those who don't.</p><ol><li><strong>Monday:</strong> post the week's outline and one small win to aim for.</li><li><strong>Wednesday:</strong> live office hours, recorded for people in other time zones.</li><li><strong>Friday:</strong> share a short recap and the three best student questions.</li></ol><h2>Giving feedback that sticks</h2><p>Lead with something specific that worked, name one thing to change, and end with the next step. Aim to reply within <strong>48 hours</strong>; a fast, short answer beats a perfect one a week later.</p><h2>When something goes wrong</h2><p>Missed a session, shipped a broken lesson, or got a hard message from a student? Post in the instructors channel the same day, fix it, and add the lesson learned to this page.</p>",
  reactLaunch:
    "<h2>Launch overview</h2><p>The React course goes live on the first Monday of next month. This page tracks everything between now and then, so nobody has to ask <em>what's left</em>.</p><h2>Timeline</h2><ol><li><strong>T minus 3 weeks:</strong> final lesson recordings and the capstone brief locked.</li><li><strong>T minus 2 weeks:</strong> beta group of ten students works through modules one to three.</li><li><strong>T minus 1 week:</strong> fix the top beta issues, publish the landing page, send the waitlist email.</li><li><strong>Launch day:</strong> open enrolment, pin the welcome post, host a live Q&amp;A at noon.</li></ol><h2>Content checklist</h2><ul><li>Every lesson has a video, a short written summary and one practice task.</li><li>Quizzes cover hooks, state, effects and data fetching.</li><li>The capstone has a starter repo, a rubric and two sample solutions.</li><li>Captions are reviewed for every video longer than five minutes.</li></ul><blockquote><p>Beta feedback so far: the pacing in module two is too fast, and the useEffect lesson needs a visual example.</p></blockquote><h2>Risks to watch</h2><p>The biggest risk is the capstone grading load. Plan for <strong>about 40 submissions in week one</strong> and book two tutors for grading before launch day.</p>",
  orgFeedbackThemes:
    '<h2>What students keep telling us</h2><p>We read every survey response and cohort review from the last two quarters and grouped them into themes. Each theme links to the changes we have made or still owe.</p><h2>Theme 1: Pacing</h2><p>Students love short lessons but feel rushed in the weeks with a project. <strong>Fix:</strong> add a buffer week after every capstone milestone and say so in the welcome video.</p><h2>Theme 2: Feedback speed</h2><ul><li>Under 48 hours: students describe the cohort as <em>supportive</em>.</li><li>Over five days: the word they use most is <em>lost</em>.</li><li>Action: set a feedback rota so no submission waits more than two days.</li></ul><h2>Theme 3: Community</h2><blockquote><p>I finished because someone noticed when I went quiet.</p></blockquote><p>Peer groups of four, with a shared channel and a Friday check-in, lifted completion by 18 percent in the pilot cohort.</p><h2>Theme 4: Mobile experience</h2><p>About 55 percent of lesson views happen on a phone. Long code samples and wide tables are the main complaints, so we are adding horizontal scrolling and a copy button to every code block.</p><h2>Next steps</h2><ol><li>Share this page with all tutors before the next planning session.</li><li>Pick one theme per month to improve and measure.</li><li>Review the numbers again at the end of the quarter.</li></ol>'
};

const DEMO_DECOR: Partial<Record<keyof typeof KB_PAGE_IDS, { icon: string; photo: string }>> = {
  orgPlaybookRoot: {
    icon: '🧭',
    photo: '1506905925346-21bda4d32df4'
  },
  reactLaunch: {
    icon: '🚀',
    photo: '1519681393784-d120267933ba'
  },
  orgFeedbackThemes: {
    icon: '💡',
    photo: '1470071459604-3b5ec3a7fe05'
  },
  orgWeeklyReview: {
    icon: '✅',
    photo: '1500534314209-a25ddb2bd429'
  },
  orgActionItems: {
    icon: '🎯',
    photo: '1477346611705-65d1883cee1e'
  },
  personalRoot: {
    icon: '🌱',
    photo: '1441974231531-c6227db76b6e'
  },
  personalWeekGoals: {
    icon: '🏔️',
    photo: '1469474968028-56623f02e42e'
  },
  personalMvcPrep: {
    icon: '📚',
    photo: '1433086966358-54859d0ed716'
  },
  sharedRoot: {
    icon: '👥',
    photo: '1501785888041-af3ef285b470'
  },
  sharedMvcHomework: {
    icon: '📝',
    photo: '1472214103451-9374bd1c798e'
  },
  sharedQuizTopics: {
    icon: '🧠',
    photo: '1446776811953-b23d57bd21aa'
  }
};

function decorateKbPages(kbPages: TNewKbPage[]): TNewKbPage[] {
  const keyById = new Map<string, keyof typeof KB_PAGE_IDS>(
    Object.entries(KB_PAGE_IDS).map(([key, id]) => [id, key as keyof typeof KB_PAGE_IDS])
  );

  return kbPages.map((page) => {
    const key = page.id ? keyById.get(page.id) : undefined;
    if (!key) return page;

    const article = DEMO_ARTICLES[key];
    const decoration = DEMO_DECOR[key];

    return {
      ...page,
      ...(article
        ? {
            content: article,
            plainText: article
              .replace(/<[^>]+>/g, ' ')
              .replace(/\s+/g, ' ')
              .trim()
          }
        : {}),
      ...(decoration
        ? {
            icon: decoration.icon,
            coverImageUrl: `https://images.unsplash.com/photo-${decoration.photo}?auto=format&fit=crop&w=2000&h=500&q=75`
          }
        : {})
    };
  });
}

function buildFavorites(adminUserId: string): TNewKbPageFavorite[] {
  return FAVORITE_KB_PAGE_IDS.map((kbPageId) => ({
    profileId: adminUserId,
    kbPageId
  }));
}

function buildShares(adminUserId: string, studentUserId: string): TNewKbPageShare[] {
  const sharedKbPageIds = [KB_PAGE_IDS.sharedRoot, KB_PAGE_IDS.sharedMvcHomework, KB_PAGE_IDS.sharedQuizTopics];

  return sharedKbPageIds.map((kbPageId) => ({
    kbPageId,
    profileId: adminUserId,
    sharedBy: studentUserId,
    permission: 'read' as const
  }));
}

export async function seedKbPages({
  testOrgId,
  adminUserId,
  studentUserId,
  mvcCourseId,
  reactCourseId
}: SeedKbPagesArgs) {
  const now = new Date().toISOString();

  // Keep udemy-test tidy by removing ad-hoc workspace pages from manual testing.
  const cleaned = await db
    .update(kbPage)
    .set({ deletedAt: now, updatedAt: now })
    .where(
      and(
        eq(kbPage.organizationId, testOrgId),
        eq(kbPage.origin, 'organization'),
        eq(kbPage.isTemplate, false),
        isNull(kbPage.deletedAt),
        notInArray(kbPage.id, NON_TEMPLATE_SEED_KB_PAGE_IDS)
      )
    )
    .returning({ id: kbPage.id });

  if (cleaned.length > 0) {
    console.log(`   ✓ Soft-deleted ${cleaned.length} stray workspace page(s)`);
  }

  const existing = await db.select({ id: kbPage.id }).from(kbPage).where(inArray(kbPage.id, SEED_KB_PAGE_IDS));

  if (existing.length > 0) {
    console.log('   ✓ Pages demo data already exists, syncing favorites');
    await db.delete(kbPageFavorite).where(eq(kbPageFavorite.profileId, adminUserId));
    const favorites = buildFavorites(adminUserId);
    await db.insert(kbPageFavorite).values(favorites);
    console.log(`   ✓ Synced ${favorites.length} favorite(s) for admin`);
    return;
  }

  const kbPages = placeKbPagesInSpaces(
    decorateKbPages(buildKbPages({ testOrgId, adminUserId, studentUserId, mvcCourseId, reactCourseId }))
  );

  await db.insert(kbSpace).values(buildKbSpaces(testOrgId, adminUserId)).onConflictDoNothing();
  await db.insert(kbPage).values(kbPages);
  console.log(`   ✓ Inserted ${kbPages.length} demo page(s)`);

  const blockPages = kbPages.filter((page) => (page.origin ?? 'organization') === 'organization' && page.content);
  for (const page of blockPages) {
    const [noteBlock] = await db
      .insert(block)
      .values({ organizationId: testOrgId, type: 'note', data: {}, createdBy: page.ownerId })
      .returning({ id: block.id });
    await db.insert(blockLocale).values({ blockId: noteBlock.id, locale: 'en', content: page.content });
    await db.insert(blockPlacement).values({ kbPageId: page.id, blockId: noteBlock.id, position: 'a0' });
  }
  console.log(`   ✓ Inserted a Note block on ${blockPages.length} demo page(s)`);

  const favorites = buildFavorites(adminUserId);
  await db.insert(kbPageFavorite).values(favorites);
  console.log(`   ✓ Inserted ${favorites.length} favorite(s) for admin`);

  const shares = buildShares(adminUserId, studentUserId);
  await db.insert(kbPageShare).values(shares);
  console.log(`   ✓ Inserted ${shares.length} share grant(s) for admin`);
}
