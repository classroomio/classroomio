import { AGENT_MODELS, DEFAULT_PICKER_MODEL_ID, type AgentModelId } from '@cio/utils/agent-models';
import { AppError } from '@cio/utils/errors';

import { enforceTokenBalance, isOrgOnPaidPlan } from './usage';

function isAgentModelId(value: unknown): value is AgentModelId {
  return typeof value === 'string' && value in AGENT_MODELS;
}

/** Returns the model id when it is a known agent model, otherwise the platform default. */
export function resolveAgentModelId(value: unknown): AgentModelId {
  return isAgentModelId(value) ? value : DEFAULT_PICKER_MODEL_ID;
}

/** Throws UPGRADE_REQUIRED (403) when a non-free model is requested by an org on the free plan. */
export async function assertAgentModelEntitled(orgId: string, modelId: AgentModelId): Promise<void> {
  if (AGENT_MODELS[modelId].isFree) return;

  const isOrgPaid = await isOrgOnPaidPlan(orgId);

  if (!isOrgPaid) {
    throw new AppError('Upgrade required to use this AI model', 'UPGRADE_REQUIRED', 403);
  }
}

/** Gate for starting or continuing an LLM-backed run: model entitlement plus remaining token balance. */
export async function assertAgentRunSpendAllowed(orgId: string, modelId: AgentModelId): Promise<void> {
  await assertAgentModelEntitled(orgId, modelId);
  await enforceTokenBalance(orgId);
}
