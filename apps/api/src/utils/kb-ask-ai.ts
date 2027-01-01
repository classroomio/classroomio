import { env } from '@cio/core/config/env';

/**
 * Whether help-site visitors who are not members of the organization may use Ask AI. Off unless KB_ASK_AI_ENABLED
 * is 'true'; signed-in members and the Knowledge Base app are not affected.
 */
export function isKbAskAiEnabled(): boolean {
  return env.KB_ASK_AI_ENABLED === 'true';
}
