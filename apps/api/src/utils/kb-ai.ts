import { env } from '@cio/core/config/env';
import { AppError, ErrorCodes } from '@api/utils/errors';

/** MCP tools that call a model for the Knowledge Base; the remote MCP server leaves them out while KB AI is off. */
export const KB_AI_MCP_TOOL_NAMES: readonly string[] = ['ask_knowledge'];

/** Whether Knowledge Base AI features are on for this server. Off unless KB_AI_ENABLED is 'true'. */
export function isKbAiEnabled(): boolean {
  return env.KB_AI_ENABLED === 'true';
}

/** Throws KB_AI_DISABLED (403) while Knowledge Base AI is off, so no model, credit or usage call runs. */
export function assertKbAiEnabled(): void {
  if (!isKbAiEnabled()) {
    throw new AppError('Knowledge Base AI features are turned off', ErrorCodes.KB_AI_DISABLED, 403);
  }
}
