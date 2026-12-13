import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isOrgOnPaidPlan: vi.fn(),
  enforceTokenBalance: vi.fn(),
  createAgentRun: vi.fn(),
  getCourseOrganizationId: vi.fn(),
  updateAgentRun: vi.fn()
}));

vi.mock('@cio/core/services/agent/usage', () => ({
  isOrgOnPaidPlan: mocks.isOrgOnPaidPlan,
  enforceTokenBalance: mocks.enforceTokenBalance
}));

vi.mock('@cio/db/queries/agent', () => ({
  appendAgentRunInstruction: vi.fn(),
  createAgentRun: mocks.createAgentRun,
  createAgentRunEvent: vi.fn(),
  getAgentRun: vi.fn(),
  getChatConversation: vi.fn(),
  listAgentRunEvents: vi.fn().mockResolvedValue([]),
  listAgentRuns: vi.fn().mockResolvedValue([]),
  listAgentRunSteps: vi.fn().mockResolvedValue([]),
  updateAgentRun: mocks.updateAgentRun
}));

vi.mock('@cio/db/queries/group', () => ({
  isCourseTeamMemberOrOrgAdmin: vi.fn().mockResolvedValue(true)
}));

vi.mock('@cio/db/queries/tag', () => ({
  getCourseOrganizationId: mocks.getCourseOrganizationId
}));

vi.mock('@cio/jobs', () => ({
  QUEUE_NAMES: { agentCourseGeneration: 'agent-course-generation' },
  enqueueAgentCourseGenerationRun: vi.fn(),
  getQueue: vi.fn(),
  isRedisConfigured: vi.fn().mockReturnValue(false),
  toJobId: vi.fn()
}));

import { AGENT_MODELS, DEFAULT_PICKER_MODEL_ID } from '@cio/utils/agent-models';
import { assertAgentRunSpendAllowed } from '@cio/core/services/agent/model-entitlement';
import { createAgentRunState } from '@api/services/agent/run-state';

const ORG_ID = '11111111-1111-4111-8111-111111111111';
const COURSE_ID = '33333333-3333-4333-8333-333333333333';
const premiumModelId = Object.keys(AGENT_MODELS).find((id) => !AGENT_MODELS[id as keyof typeof AGENT_MODELS].isFree);

describe('agent run spend gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isOrgOnPaidPlan.mockResolvedValue(false);
    mocks.enforceTokenBalance.mockResolvedValue({ remaining: 1 });
    mocks.getCourseOrganizationId.mockResolvedValue(ORG_ID);
    const createdRun = { id: 'run-1', phase: 'planning', status: 'queued', executionCursor: {} };
    mocks.createAgentRun.mockResolvedValue(createdRun);
    mocks.updateAgentRun.mockResolvedValue(createdRun);
  });

  it('has a premium model to test against', () => {
    expect(premiumModelId).toBeDefined();
  });

  it('rejects a premium model for an org on the free plan', async () => {
    await expect(assertAgentRunSpendAllowed(ORG_ID, premiumModelId as never)).rejects.toMatchObject({
      code: 'UPGRADE_REQUIRED'
    });
  });

  it('allows a premium model for a paid org with balance', async () => {
    mocks.isOrgOnPaidPlan.mockResolvedValue(true);

    await expect(assertAgentRunSpendAllowed(ORG_ID, premiumModelId as never)).resolves.toBeUndefined();
  });

  it('propagates TOKEN_LIMIT_REACHED when the balance is exhausted', async () => {
    mocks.enforceTokenBalance.mockRejectedValue(
      Object.assign(new Error('Token limit reached'), { code: 'TOKEN_LIMIT_REACHED' })
    );

    await expect(assertAgentRunSpendAllowed(ORG_ID, DEFAULT_PICKER_MODEL_ID)).rejects.toMatchObject({
      code: 'TOKEN_LIMIT_REACHED'
    });
  });

  it('refuses to create a run on a premium model chosen through the client cursor', async () => {
    await expect(
      createAgentRunState({
        orgId: ORG_ID,
        userId: 'user-1',
        courseId: COURSE_ID,
        executionCursor: { modelId: premiumModelId }
      })
    ).rejects.toMatchObject({ code: 'UPGRADE_REQUIRED' });
    expect(mocks.createAgentRun).not.toHaveBeenCalled();
  });

  it('refuses to create a run when the token balance is exhausted', async () => {
    mocks.enforceTokenBalance.mockRejectedValue(
      Object.assign(new Error('Token limit reached'), { code: 'TOKEN_LIMIT_REACHED' })
    );

    await expect(createAgentRunState({ orgId: ORG_ID, userId: 'user-1', courseId: COURSE_ID })).rejects.toMatchObject({
      code: 'TOKEN_LIMIT_REACHED'
    });
    expect(mocks.createAgentRun).not.toHaveBeenCalled();
  });

  it('drops reserved worker keys from a client supplied cursor', async () => {
    await createAgentRunState({
      orgId: ORG_ID,
      userId: 'user-1',
      courseId: COURSE_ID,
      executionCursor: { bullmq: { jobId: 'other-run-job' }, workerRound: 9, step: 'keep' }
    });

    const persisted = mocks.createAgentRun.mock.calls[0][0].executionCursor;

    expect(persisted).toEqual({ step: 'keep', modelId: DEFAULT_PICKER_MODEL_ID });
  });
});
