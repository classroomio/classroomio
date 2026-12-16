import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

import { DEMO_STUDENT, loginAsAdmin, loginAsStudent } from '../helpers/login';

const API_URL = process.env.DEMO_API_URL ?? 'http://localhost:3002';
const ORG_SITE_NAME = 'coursera-test';
const ORG_ID = '2b8f4a1c-6d3e-4b2a-9f7e-1c4d8a6e9b0f';
const COURSE_ID = '7e000000-2000-4000-8000-000000000001';
const PARAGRAPH_QUESTION_TYPE = 3;
const CHECK_TIMEOUT_MS = 60_000;

const ESSAY =
  'Privacy rules protect the trust between patients and the people who care for them. ' +
  'When a nurse turns a screen away from the corridor or confirms a caller before sharing results, ' +
  'the patient learns that their story stays inside the clinic. Clear rules also protect staff, because ' +
  'access is limited to the people treating a patient and audits become routine rather than accusatory.';

function apiHeaders() {
  return {
    'cio-org-id': ORG_ID,
    'Content-Type': 'application/json',
    Origin: process.env.DEMO_BASE_URL ?? 'http://localhost:4173'
  };
}

async function createEssayExercise(request: APIRequestContext) {
  const response = await request.post(`${API_URL}/course/${COURSE_ID}/exercise`, {
    headers: apiHeaders(),
    data: {
      courseId: COURSE_ID,
      title: `Originality demo essay ${Date.now()}`,
      order: 99,
      questions: [{ question: 'Why do privacy rules matter?', questionTypeId: PARAGRAPH_QUESTION_TYPE, points: 10 }]
    }
  });
  expect(response.ok()).toBeTruthy();

  const body = await response.json();
  return body.data as { id: string; questions?: { id: number }[] };
}

async function submitEssay(request: APIRequestContext, exerciseId: string, questionId: number) {
  const response = await request.post(`${API_URL}/course/${COURSE_ID}/exercise/${exerciseId}/submission`, {
    headers: apiHeaders(),
    data: { exerciseId, answers: [{ questionId, answer: `<p>${ESSAY}</p>` }] }
  });
  expect(response.ok()).toBeTruthy();

  const body = await response.json();
  return body.data.id as string;
}

async function deleteExercise(request: APIRequestContext, exerciseId: string) {
  await request.delete(`${API_URL}/course/${COURSE_ID}/exercise/${exerciseId}`, { headers: apiHeaders() });
}

async function enableOriginality(page: Page) {
  await page.goto(`/org/${ORG_SITE_NAME}/settings/originality`);
  await expect(page.getByTestId('originality-settings')).toBeVisible({ timeout: 60_000 });

  const enabledSwitch = page.locator('#originality-enabled');
  if ((await enabledSwitch.getAttribute('data-state')) === 'checked') return;

  await enabledSwitch.click();
  await page.getByTestId('page-settings-save').click();
  await expect(page.getByTestId('page-settings-actions')).toBeHidden({ timeout: 15_000 });
}

test('teacher enables originality, opens a report and records a review', async ({ page, browser }) => {
  test.setTimeout(180_000);

  await loginAsAdmin(page);
  await enableOriginality(page);

  const exercise = await createEssayExercise(page.request);
  const questionId = exercise.questions?.[0]?.id;
  expect(questionId).toBeTruthy();

  try {
    const studentContext = await browser.newContext({ baseURL: process.env.DEMO_BASE_URL ?? 'http://localhost:4173' });
    const studentPage = await studentContext.newPage();
    await loginAsStudent(studentPage);
    const submissionId = await submitEssay(studentPage.request, exercise.id, questionId!);

    await studentPage.goto(`/courses/${COURSE_ID}/exercises/${exercise.id}?org=${ORG_SITE_NAME}`);
    await expect(studentPage.getByTestId('student-originality-score')).toContainText('%', {
      timeout: CHECK_TIMEOUT_MS
    });

    await page.goto(`/courses/${COURSE_ID}/submissions/${submissionId}/originality?exercise=${exercise.id}`);
    await expect(page.getByTestId('originality-report')).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId('originality-overall-score')).toBeVisible({ timeout: CHECK_TIMEOUT_MS });
    await expect(page.getByTestId('originality-document-text')).toContainText('Privacy rules protect the trust');

    await page.locator('#originality-review-needs_follow_up').click();
    await page.getByTestId('originality-review-save').click();
    await expect(page.getByTestId('originality-review-save')).toBeDisabled({ timeout: 15_000 });

    await page.reload();
    await expect(page.locator('#originality-review-needs_follow_up')).toHaveAttribute('data-state', 'checked', {
      timeout: 60_000
    });

    await studentPage.reload();
    await expect(studentPage.getByTestId('student-originality-card')).toBeVisible({ timeout: 60_000 });
    await expect(studentPage.getByTestId('student-originality-card')).not.toContainText(DEMO_STUDENT.email);

    await studentContext.close();
  } finally {
    await deleteExercise(page.request, exercise.id);
  }
});
