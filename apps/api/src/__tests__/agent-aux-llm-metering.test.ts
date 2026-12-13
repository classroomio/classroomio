import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  enforceTokenBalance: vi.fn(),
  recordTokenUsage: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  getChatConversation: vi.fn(),
  saveChatMessages: vi.fn(),
  summarizeConversation: vi.fn()
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  enforceTokenBalance: mocks.enforceTokenBalance,
  recordTokenUsage: mocks.recordTokenUsage
}));

vi.mock('@cio/db/queries/tag', () => ({
  getCourseOrganizationId: mocks.getCourseOrganizationId
}));

vi.mock('@api/services/agent/chat-history', () => ({
  getChatConversation: mocks.getChatConversation,
  saveChatMessages: mocks.saveChatMessages
}));

vi.mock('@cio/core/services/agent/summarize', () => ({
  summarizeConversation: mocks.summarizeConversation
}));

import { compactConversation } from '@api/services/agent/compact';
import { assertCourseInOrg, recordAuxiliaryLlmUsage } from '@api/services/agent/aux-usage';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const usage = { promptTokens: 10, completionTokens: 5, totalTokens: 15 };

describe('auxiliary LLM metering', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.enforceTokenBalance.mockResolvedValue({ remaining: 1 });
    mocks.getChatConversation.mockResolvedValue({ id: 'conv-1', courseId: COURSE_ID, messages: [{ role: 'user' }] });
    mocks.summarizeConversation.mockImplementation(async (options) => {
      await options.onUsage(usage, 'model-x');
      return 'summary';
    });
  });

  it('refuses to compact when the org has no token balance and never calls the model', async () => {
    mocks.enforceTokenBalance.mockRejectedValue(Object.assign(new Error('limit'), { code: 'TOKEN_LIMIT_REACHED' }));

    await expect(compactConversation('conv-1', 'user-1', ORG_ID)).rejects.toMatchObject({
      code: 'TOKEN_LIMIT_REACHED'
    });
    expect(mocks.summarizeConversation).not.toHaveBeenCalled();
  });

  it('records compaction usage against the org and the conversation course', async () => {
    await compactConversation('conv-1', 'user-1', ORG_ID);

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(ORG_ID, 'user-1', COURSE_ID, usage, 'model-x');
  });

  it('records course-less usage in the org-level bucket instead of skipping it', async () => {
    await recordAuxiliaryLlmUsage({ orgId: ORG_ID, userId: 'user-1' }, usage, 'model-x');

    expect(mocks.recordTokenUsage).toHaveBeenCalledWith(
      ORG_ID,
      'user-1',
      '00000000-0000-0000-0000-000000000000',
      usage,
      'model-x'
    );
  });

  it('rejects a course id from another organization', async () => {
    mocks.getCourseOrganizationId.mockResolvedValue('99999999-9999-4999-8999-999999999999');

    await expect(assertCourseInOrg(COURSE_ID, ORG_ID)).rejects.toMatchObject({ code: 'COURSE_ORG_MISMATCH' });
  });
});
