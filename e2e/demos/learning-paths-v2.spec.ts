import { test, expect, type Page } from '@playwright/test';

import { signIn } from '../helpers/login';

/**
 * Walkthrough of Learning Paths v2 (#1727) on the seeded udemy-test org.
 *
 * Needs the seed plus: udemy-test on a plan with certificates, a cohort named
 * "Spring Engineering Cohort" with a few students, and tags "Engineering" and
 * "Frontend". The API, dashboard and jobs worker must be running so path
 * progress sync and group enrollment happen.
 */
const ADMIN = { email: 'admin@test.com', password: '123456' } as const;
const STUDENT = { email: 'student@test.com', password: '123456' } as const;
const PATH = 'Pr6Qx8zW';
const REACT_COURSE_ID = '16e3bc8d-5d1b-4708-988e-93abae288ccf';
const COHORT = 'Spring Engineering Cohort';

test.use({
  viewport: { width: 1440, height: 900 },
  video: { mode: 'on', size: { width: 1440, height: 900 } }
});

async function caption(page: Page, text: string) {
  await page.evaluate((label) => {
    const id = 'demo-caption';
    const existing = document.getElementById(id);
    const node = existing ?? document.createElement('div');
    node.id = id;
    node.textContent = label;
    Object.assign(node.style, {
      position: 'fixed',
      left: '50%',
      bottom: '24px',
      transform: 'translateX(-50%)',
      zIndex: '2147483647',
      padding: '10px 18px',
      borderRadius: '999px',
      background: 'rgba(15, 23, 42, 0.88)',
      color: 'white',
      font: '600 15px system-ui, sans-serif',
      pointerEvents: 'none'
    });
    if (!existing) document.body.append(node);
  }, text);
  await page.waitForTimeout(1400);
}

async function pause(page: Page, ms = 1200) {
  await page.waitForTimeout(ms);
}

async function openPathPage(page: Page, tab = '') {
  await page.goto(`/paths/${PATH}${tab}`);
  await expect(page.getByTestId('path-header-share')).toBeVisible({ timeout: 60_000 });
}

async function openCourseMenu(page: Page, courseTitle: string, item: string) {
  const row = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: courseTitle, exact: true }) });
  await row.getByRole('button', { name: 'Course options' }).click();
  await page.getByRole('menuitem', { name: item }).click();
}

async function switchAccount(page: Page, credentials: { email: string; password: string }) {
  await page.goto('/login?org=false');
  await page.request.post('/api/auth/sign-out', { data: {}, headers: { 'Content-Type': 'application/json' } });
  await signIn(page, credentials);
}

const API_BASE_URL = process.env.API_BASE_URL ?? 'http://localhost:3002';

type ResetCourse = { courseId: string; title: string };
type ResetMember = { id: string; email?: string | null; profile?: { email?: string | null } | null };
type ResetRule = { id: string; kind: string };

async function apiJson(page: Page, path: string, init?: { method?: string; body?: unknown }) {
  const response = await page.request.fetch(`${API_BASE_URL}${path}`, {
    method: init?.method ?? 'GET',
    data: init?.body,
    headers: { 'Content-Type': 'application/json' }
  });
  const text = await response.text();

  return text ? (JSON.parse(text) as { data?: unknown }) : {};
}

/** Restores the seeded walkthrough state the spec overwrites, through the same API the dashboard uses. */
async function resetWalkthroughBaseline(page: Page) {
  const detail = await apiJson(page, `/learning-path/${PATH}`);
  const courses = ((detail.data as { courses?: ResetCourse[] } | undefined)?.courses ?? []).map((course) => ({
    courseId: course.courseId,
    title: course.title
  }));
  const courseByTitle = new Map(courses.map((course) => [course.title, course.courseId]));

  const resetCourseSettings = async (title: string, settings: Record<string, unknown>) => {
    const courseId = courseByTitle.get(title);
    if (!courseId) return;

    await apiJson(page, `/learning-path/${PATH}/courses/${courseId}`, { method: 'PATCH', body: settings });
  };

  await resetCourseSettings('Modern Web Development with React', {
    requirement: { kind: 'course_completion' },
    dueKind: 'none',
    dueDate: null,
    dueDays: null
  });
  await resetCourseSettings('Data Science with Python and Pandas', { dueKind: 'none', dueDate: null, dueDays: null });
  await resetCourseSettings('Testing JavaScript Apps', { isActive: true });

  await apiJson(page, `/learning-path/${PATH}/settings`, {
    method: 'PATCH',
    body: { isPaused: false, replacesCourseCertificates: false }
  });
  await apiJson(page, `/learning-path/${PATH}/tags`, { method: 'PUT', body: { tagIds: [] } });
  await apiJson(page, `/learning-path/${PATH}/invite-link`, { method: 'PATCH', body: { isRevoked: true } });

  const rules = await apiJson(page, `/learning-path/${PATH}/enrollment-rules`);
  const ruleItems = ((rules.data as ResetRule[] | undefined) ?? []).filter((rule) => rule.kind === 'COHORT');

  for (const rule of ruleItems) {
    await apiJson(page, `/learning-path/${PATH}/enrollment-rules/${rule.id}`, { method: 'DELETE' });
  }

  const members = await apiJson(page, `/learning-path/${PATH}/members?search=student@test.com&page=1&limit=20`);
  const memberItems = (members.data as ResetMember[] | undefined) ?? [];
  const studentMember = memberItems.find(
    (member) => member.email === STUDENT.email || member.profile?.email === STUDENT.email
  );

  if (studentMember) {
    await apiJson(page, `/learning-path/${PATH}/members/${studentMember.id}`, { method: 'DELETE' });
  }
}

test.beforeEach(async ({ page }) => {
  await switchAccount(page, ADMIN);
  await resetWalkthroughBaseline(page);
});

test.afterEach(async ({ page }) => {
  await resetWalkthroughBaseline(page).catch(() => undefined);
});

test('learning paths v2 walkthrough', async ({ page }) => {
  test.setTimeout(15 * 60_000);

  await test.step('per-course rules: what counts as done, due dates, hide', async () => {
    await openPathPage(page);
    await caption(page, 'Per-course rules in a path');

    await openCourseMenu(page, 'Modern Web Development with React', 'What counts as done');
    const requirementDialog = page.getByRole('dialog');
    await requirementDialog.getByText('Reach a progress level and pass an exercise').click();
    await requirementDialog.getByRole('button', { name: /Choose an exercise/ }).click();
    await page.getByRole('option', { name: 'Components And Props Quiz' }).click();
    await requirementDialog.getByLabel('Pass mark (%)').fill('70');
    await pause(page);
    await requirementDialog.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('80% progress and pass Components And Props Quiz')).toBeVisible();
    await pause(page);

    await caption(page, 'Due dates: on a date, or days after joining or unlocking');
    await openCourseMenu(page, 'Modern Web Development with React', 'Due date');
    const reactDue = page.getByRole('dialog');
    await reactDue.getByText('On a date').click();
    await reactDue.getByRole('textbox', { name: 'Due date' }).fill('2026-12-05');
    await pause(page);
    await reactDue.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Due Dec 5, 2026')).toBeVisible();

    await openCourseMenu(page, 'Data Science with Python and Pandas', 'Due date');
    const pandasDue = page.getByRole('dialog');
    await pandasDue.getByText('Days after joining the path').click();
    await pandasDue.getByLabel('Number of days').fill('14');
    await pause(page);
    await pandasDue.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByText('Due 14 days after joining')).toBeVisible();

    await caption(page, 'Hide a course without removing it');
    await openCourseMenu(page, 'Testing JavaScript Apps', 'Hide from learners');
    await expect(page.getByText('Hidden', { exact: true })).toBeVisible();
    await pause(page, 2000);
  });

  await test.step('people: groups, enrollment sources and overdue', async () => {
    await openPathPage(page, '/people');
    await caption(page, 'Enroll a whole cohort as a group');
    await page.getByRole('tab', { name: 'Groups' }).click();
    await page.getByTestId('path-groups-add').click();
    const groupDialog = page.getByRole('dialog');
    await groupDialog.getByRole('button', { name: /Choose a cohort/ }).click();
    await page.getByRole('option', { name: COHORT }).click();
    await groupDialog.getByRole('switch', { name: 'Send welcome email' }).click();
    await pause(page);
    await page.getByTestId('path-groups-add-submit').click();
    await expect(page.getByText(COHORT).first()).toBeVisible();
    await expect(page.getByText(/[1-9]\d* members?/)).toBeVisible({ timeout: 60_000 });
    await pause(page, 1500);

    await caption(page, 'See who a group enrolled, and how everyone joined');
    await page.getByRole('button', { name: 'View people' }).click();
    await expect(page.getByText(`Cohort: ${COHORT}`).first()).toBeVisible();
    await pause(page, 2000);

    await caption(page, 'People enrolled by a group can only leave with the group');
    await page.getByRole('row').nth(1).getByRole('button').last().click();
    await expect(page.getByText('Enrolled through a group')).toBeVisible();
    await pause(page, 1800);
    await page.keyboard.press('Escape');

    await caption(page, 'Next due date and an overdue filter');
    await page
      .getByRole('button', { name: /Cohort:/ })
      .first()
      .click();
    await page.getByRole('option', { name: 'All sources' }).click();
    await page.getByRole('switch', { name: 'Overdue only' }).click();
    await expect(page.getByText('Overdue').first()).toBeVisible({ timeout: 60_000 });
    await pause(page, 2000);

    await page.getByRole('row').nth(1).getByRole('button').last().click();
    await page.getByRole('menuitem', { name: 'View' }).click();
    await expect(page.getByText('Enrolled via')).toBeVisible({ timeout: 30_000 });
    await caption(page, 'Each person: due dates per course and how they were enrolled');
    await pause(page, 2000);
  });

  await test.step('settings: topics, privacy, display, reminders and pause', async () => {
    await openPathPage(page, '/settings');
    await caption(page, 'Cover image alt text and topics');
    await page.getByLabel('Cover image description').fill('Developer laptop showing React and TypeScript code');
    await page.getByText('No tags selected').locator('..').getByRole('button').click();
    await page.getByRole('button', { name: 'Engineering' }).click();
    await page.getByRole('button', { name: 'Frontend' }).click();
    await page.keyboard.press('Escape');
    await pause(page);

    await caption(page, 'Show course authors and the time to complete');
    await page.getByRole('switch', { name: 'Show course authors' }).scrollIntoViewIfNeeded();
    await page.getByRole('switch', { name: 'Show course authors' }).click();
    await page.getByLabel('Duration in minutes').fill('480');
    await pause(page);

    await caption(page, 'Due date reminder schedule');
    await page.getByTestId('path-settings-reminder-days').fill('14, 3, 1');
    await pause(page);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Learning path settings updated')).toBeVisible();
    await pause(page);

    await caption(page, 'Pause a path without removing anyone');
    await page.getByRole('switch', { name: 'Pause access' }).scrollIntoViewIfNeeded();
    await page.getByRole('switch', { name: 'Pause access' }).click();
    await expect(page.getByRole('heading', { name: 'Pause access to this path?' })).toBeVisible();
    await pause(page, 2500);
    await page.getByTestId('path-settings-pause-confirm').click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByTestId('path-header-paused')).toBeVisible();
    await pause(page, 1500);
  });

  await test.step('share link with QR code', async () => {
    await caption(page, 'Share link with a QR code');
    await page.getByTestId('path-header-share').click();
    const shareDialog = page.getByRole('dialog');
    const createLinkButton = shareDialog.getByRole('button', { name: 'Create invite link' });

    if (await createLinkButton.isVisible().catch(() => false)) {
      await createLinkButton.click();
    } else {
      await shareDialog.getByRole('switch', { name: 'Link is active' }).click();
    }

    await expect(shareDialog.getByRole('img', { name: /QR code for/ })).toBeVisible();
    await pause(page, 2000);

    await caption(page, 'Turning the link off and on issues a new link');
    const linkField = shareDialog.getByRole('textbox', { name: 'Share link' });
    const firstLink = await linkField.inputValue();
    await shareDialog.getByRole('switch', { name: 'Link is active' }).click();
    await expect(shareDialog.getByText('This link is disabled.', { exact: false })).toBeVisible();
    await pause(page);
    await shareDialog.getByRole('switch', { name: 'Link is active' }).click();
    await expect(linkField).not.toHaveValue(firstLink);
    await pause(page, 1800);
    await page.keyboard.press('Escape');
  });

  await test.step('learner view of a paused path', async () => {
    await openPathPage(page, '/people');
    await page.getByRole('button', { name: 'Add', exact: true }).click();
    const addDialog = page.getByRole('dialog');
    await addDialog.getByPlaceholder('Search organization students').fill('student@test');
    await addDialog.getByText('student@test.com').click();
    await addDialog.getByText('Send course access email').click();
    await addDialog.getByRole('button', { name: 'Grant Access' }).click();
    await expect(page.getByText('1 member added successfully')).toBeVisible();

    await switchAccount(page, STUDENT);
    await page.goto(`/lms/paths/${PATH}`);
    await expect(page.getByText('This path is paused').first()).toBeVisible({ timeout: 60_000 });
    await caption(page, 'Learners see a paused path; their progress is kept');
    await pause(page, 2500);
  });

  await test.step('resume the path; the learner sees rules, due dates and authors', async () => {
    await switchAccount(page, ADMIN);
    await openPathPage(page, '/settings');
    await page.getByRole('switch', { name: 'Pause access' }).scrollIntoViewIfNeeded();
    await page.getByRole('switch', { name: 'Pause access' }).click();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByTestId('path-header-paused')).toBeHidden();

    await switchAccount(page, STUDENT);
    await page.goto('/lms/mylearning');
    await expect(page.getByText('Full-Stack Professional').first()).toBeVisible({ timeout: 60_000 });
    await caption(page, 'My Learning puts overdue paths first');
    await pause(page, 2200);

    await page.goto(`/lms/paths/${PATH}`);
    await expect(page.getByText(/Next due/).first()).toBeVisible({ timeout: 60_000 });
    await caption(page, 'Due dates, what counts as done, authors and duration');
    await pause(page, 1500);
    await page.getByText('Reach 80% progress and pass Components And Props Quiz (70%)').scrollIntoViewIfNeeded();
    await pause(page, 2500);
  });

  await test.step('public catalog filtered by topic', async () => {
    await page.goto('/learning-paths?org=udemy-test');
    await expect(page.getByRole('group', { name: 'Topics' })).toBeVisible({ timeout: 60_000 });
    await caption(page, 'Visitors filter the path catalog by topic');
    await page.getByRole('button', { name: 'Engineering' }).click();
    await expect(page).toHaveURL(/tags=engineering/);
    await pause(page, 2200);
    await page.goto('/login?org=false');
  });

  await test.step('certificates, analytics and the report', async () => {
    await switchAccount(page, ADMIN);
    await openPathPage(page, '/certificates?tab=settings');
    await caption(page, 'Award only the path certificate');
    await page.getByRole('radio', { name: 'Only the path certificate' }).click();
    await expect(page.getByText('Certificate choice saved').first()).toBeVisible();
    await pause(page, 1800);

    await openPathPage(page, '/analytics');
    await expect(page.getByText('Overdue', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await caption(page, 'Overdue counts courses past their path due date');
    await pause(page, 2500);
    const exportButton = page.getByTestId('path-analytics-export-report');
    await exportButton.scrollIntoViewIfNeeded();
    await caption(page, 'Course funnel by requirement, with overdue and blocked counts');
    await pause(page, 2500);
    const download = page.waitForEvent('download');
    await exportButton.click();
    expect((await download).suggestedFilename()).toBe('full-stack-professional-report.csv');
    await caption(page, 'Full report as CSV: one row per student and course');
    await pause(page, 1500);
  });

  await test.step('course settings: alt text and time to complete', async () => {
    await page.goto(`/courses/${REACT_COURSE_ID}/settings`);
    await expect(page.getByTestId('course-settings-banner-alt')).toBeVisible({ timeout: 60_000 });
    await caption(page, 'Course cover alt text and time to complete');
    await page.getByTestId('course-settings-banner-alt').fill('React logo on a dark code editor');
    await page.getByPlaceholder('Estimated from the content').fill('90');
    await pause(page);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Update successful').first()).toBeVisible();
    await pause(page, 1500);
  });
});
