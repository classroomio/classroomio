import { beforeEach, describe, expect, it, vi } from 'vitest';

const lessonShowsHtmlPage = vi.fn();
const assertOrgTeamMember = vi.fn();

vi.mock('@cio/core/services/block/html-page', () => ({
  createHtmlPage: vi.fn(),
  deriveHtmlPageName: vi.fn(),
  getHtmlPageReference: vi.fn(),
  lessonShowsHtmlPage: (...args: unknown[]) => lessonShowsHtmlPage(...args),
  readHtmlPage: vi.fn(),
  renameHtmlPage: vi.fn()
}));
vi.mock('@api/services/v1/shared', () => ({
  assertOrgTeamMember: (...args: unknown[]) => assertOrgTeamMember(...args)
}));
vi.mock('@cio/db/queries/block', () => ({ getLessonBlockScope: vi.fn() }));
vi.mock('@cio/ai-assistant/providers', () => ({ pickAnyConfiguredProvider: vi.fn() }));
vi.mock('@cio/core/services/agent/usage', () => ({ enforceTokenBalance: vi.fn(), recordTokenUsage: vi.fn() }));
vi.mock('@cio/core/utils/html-content', () => ({ signHtmlContentUrl: vi.fn() }));
vi.mock('@api/services/agent/html-generation', () => ({ generateHtmlDocument: vi.fn() }));

import { assertLessonHtmlPageAccess } from '@api/services/lesson/html-page';

describe('assertLessonHtmlPageAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    assertOrgTeamMember.mockResolvedValue(1);
  });

  it('lets course staff open a page the lesson shows', async () => {
    lessonShowsHtmlPage.mockResolvedValue(true);

    await expect(assertLessonHtmlPageAccess('org-1', 'lesson-1', 'page-1', 'user-1')).resolves.toBeUndefined();
    expect(assertOrgTeamMember).not.toHaveBeenCalled();
  });

  it('requires an org admin or tutor for a page the lesson does not show', async () => {
    lessonShowsHtmlPage.mockResolvedValue(false);
    assertOrgTeamMember.mockRejectedValue(Object.assign(new Error('forbidden'), { statusCode: 403 }));

    await expect(assertLessonHtmlPageAccess('org-1', 'lesson-1', 'page-1', 'user-1')).rejects.toMatchObject({
      statusCode: 403
    });
    expect(assertOrgTeamMember).toHaveBeenCalledWith('org-1', 'user-1');
  });

  it('lets an org admin or tutor reuse a library page', async () => {
    lessonShowsHtmlPage.mockResolvedValue(false);

    await expect(assertLessonHtmlPageAccess('org-1', 'lesson-1', 'page-1', 'admin-1')).resolves.toBeUndefined();
  });
});
