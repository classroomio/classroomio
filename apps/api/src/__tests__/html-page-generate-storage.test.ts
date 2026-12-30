import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AppError, ErrorCodes } from '@cio/utils/errors';
import { HTML_PAGE_MAX_BYTES } from '@cio/utils/validation/block';

const mocks = vi.hoisted(() => ({
  assertStorageCapacityOrThrow: vi.fn(),
  enforceTokenBalance: vi.fn(),
  recordTokenUsage: vi.fn(),
  generateHtmlDocument: vi.fn(),
  createHtmlPage: vi.fn(),
  readHtmlPage: vi.fn()
}));

vi.mock('@cio/db/queries/block', () => ({
  getLessonBlockScope: vi.fn().mockResolvedValue({ organizationId: 'org-1' })
}));

vi.mock('@cio/ai-assistant/providers', () => ({
  pickAnyConfiguredProvider: () => ({ provider: 'openai', apiKey: 'test' })
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  recordTokenUsage: mocks.recordTokenUsage
}));

vi.mock('@cio/core/services/assets/storage-limit', () => ({
  assertStorageCapacityOrThrow: mocks.assertStorageCapacityOrThrow
}));

vi.mock('@cio/core/services/block/html-page', () => ({
  createHtmlPage: mocks.createHtmlPage,
  deriveHtmlPageName: () => 'ai-page.html',
  getHtmlPageReference: vi.fn(),
  lessonShowsHtmlPage: vi.fn().mockResolvedValue(true),
  readHtmlPage: mocks.readHtmlPage,
  renameHtmlPage: vi.fn()
}));

vi.mock('@cio/core/utils/html-content', () => ({ signHtmlContentUrl: () => 'https://content.test/page' }));
vi.mock('@api/services/v1/shared', () => ({ assertOrgTeamMember: vi.fn() }));
vi.mock('@api/services/agent/html-generation', () => ({ generateHtmlDocument: mocks.generateHtmlDocument }));

import { generateLessonHtmlPage } from '@api/services/lesson/html-page';

const usage = { promptTokens: 1, completionTokens: 2, totalTokens: 3 };

describe('generateLessonHtmlPage storage limit', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.assertStorageCapacityOrThrow.mockResolvedValue(undefined);
    mocks.readHtmlPage.mockResolvedValue('<p>Old</p>');
    mocks.generateHtmlDocument.mockResolvedValue({ html: '<p>Hi</p>', usage, modelName: 'model-1' });
    mocks.createHtmlPage.mockResolvedValue({ name: 'ai-page.html', assetId: 'asset-1', size: 9 });
  });

  it.each([
    ['a new page', { prompt: 'Quiz' }],
    ['a rewrite', { prompt: 'Bigger title', assetId: 'asset-0' }]
  ])('refuses %s without using or charging tokens when storage is full', async (_label, input) => {
    mocks.assertStorageCapacityOrThrow.mockRejectedValue(
      new AppError('Storage limit reached', ErrorCodes.STORAGE_LIMIT_REACHED, 403, 'storageBytes')
    );

    await expect(generateLessonHtmlPage('course-1', 'lesson-1', 'user-1', input)).rejects.toMatchObject({
      code: ErrorCodes.STORAGE_LIMIT_REACHED
    });

    expect(mocks.generateHtmlDocument).not.toHaveBeenCalled();
    expect(mocks.recordTokenUsage).not.toHaveBeenCalled();
    expect(mocks.createHtmlPage).not.toHaveBeenCalled();
  });

  it('requires room for the largest page, then charges and stores it', async () => {
    await expect(generateLessonHtmlPage('course-1', 'lesson-1', 'user-1', { prompt: 'Quiz' })).resolves.toMatchObject({
      assetId: 'asset-1'
    });

    expect(mocks.assertStorageCapacityOrThrow).toHaveBeenCalledWith('org-1', HTML_PAGE_MAX_BYTES);
    expect(mocks.recordTokenUsage).toHaveBeenCalledWith('org-1', 'user-1', 'course-1', usage, 'model-1');
  });
});
