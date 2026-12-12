import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from 'ai';

import { AIProvider } from '@cio/ai-assistant';
import { createModel, getProviderConfigForProvider } from '@cio/ai-assistant/providers';
import { enforceTokenBalance, isOrgOnPaidPlan, recordTokenUsage } from '@cio/core/services/agent/usage';
import { sanitizeDanglingToolCalls } from '@cio/core/services/agent/sanitize-tool-calls';
import { getOrganizationById } from '@cio/db/queries/organization';
import { getSiteByOrgId } from '@cio/db/queries/site';
import { AGENT_MODELS, DEFAULT_PICKER_MODEL_ID } from '@cio/utils/agent-models';
import { SITE_BUILDER_AGENT_GUIDE } from '@cio/utils/site-builder';
import type { TAgentSiteChatBody } from '@cio/utils/validation/agent';
import { getSitePageDetail } from '@api/services/site/pages';
import { buildSiteAgentTools } from '@api/services/site/agent-tools';
import { AppError, ErrorCodes } from '@api/utils/errors';

/** `ai_token_usage.course_id` is NOT NULL but carries no FK, so spend outside a course uses the nil UUID. */
const UNATTRIBUTED_COURSE_ID = '00000000-0000-0000-0000-000000000000';

export const SITE_ASSISTANT_MAX_STEPS = 24;

type TSiteAssistantPage = { id: string; kind: string; slug: string; title: string };

export type TSiteAssistantContext = {
  organizationName: string;
  page: TSiteAssistantPage | null;
};

/**
 * The site assistant's system prompt. It holds no per-request data, so providers can cache it with the tools.
 */
export function buildSiteAssistantSystemPrompt(): string {
  return `You are the ClassroomIO site assistant. You help an organization admin build and edit their public website in Site Builder by calling your tools. You are talking to that admin inside the Site Builder editor, next to a live preview of the page.

## How to work
- Act on clear requests straight away with your tools; do not describe changes you could make yourself. Ask one short question only when you are missing something you must not invent, such as testimonials, prices or contact details.
- Prefer a few calls that each do a lot: insert several blocks in one insert_site_blocks call.
- After you change something, reply in two or three sentences: what you changed, on which page, and anything the admin must fill in or decide. The preview updates by itself, so do not paste the page content back.
- When a tool returns an error, read it, fix your input and try once more. If it is a plan limit or a permission problem, explain it instead of retrying.
- Be exact about scope: the theme, header, footer and other chrome apply to every page, while blocks and page settings belong to one page.
- Write in the language the admin writes in.

${SITE_BUILDER_AGENT_GUIDE}`;
}

/**
 * The per-request context the assistant needs, sent as the first user turn so the system prompt stays cacheable.
 */
export function buildSiteAssistantContextMessage(context: TSiteAssistantContext): string {
  const lines = [`Organization: ${context.organizationName}`];

  if (context.page) {
    const path = context.page.slug ? `/${context.page.slug}` : '/';

    lines.push(
      `The admin has this page open in the editor: "${context.page.title}" (${context.page.kind}, ${path}, pageId ${context.page.id}). When they say "this page" or do not name a page, they mean this one.`
    );
  }

  return lines.join('\n');
}

async function loadSiteAssistantPage(orgId: string, pageId: string | undefined): Promise<TSiteAssistantPage | null> {
  if (!pageId) return null;

  const detail = await getSitePageDetail(orgId, pageId);

  return { id: detail.id, kind: detail.kind, slug: detail.slug, title: detail.title };
}

/**
 * Streams one site assistant turn for an org admin. Tool calls write the site's working copy only; nothing publishes.
 * Charges the organization's AI allowance like the course assistant.
 */
export async function streamSiteAssistantChat(orgId: string, userId: string, body: TAgentSiteChatBody) {
  const modelId = body.model ?? DEFAULT_PICKER_MODEL_ID;
  const modelDescriptor = AGENT_MODELS[modelId];
  const baseProviderConfig = getProviderConfigForProvider(modelDescriptor.provider as AIProvider);

  if (!baseProviderConfig) {
    throw new AppError(`AI assistant is not configured for model "${modelId}"`, 'AI_NOT_CONFIGURED', 503);
  }

  const site = await getSiteByOrgId(orgId);

  if (!site) {
    throw new AppError('Site Builder is not set up for this organization', ErrorCodes.SITE_NOT_FOUND, 404);
  }

  const isPaid = await isOrgOnPaidPlan(orgId);

  if (!modelDescriptor.isFree && !isPaid) {
    throw new AppError('Upgrade required to use this AI model', 'UPGRADE_REQUIRED', 403);
  }

  await enforceTokenBalance(orgId);

  const organization = await getOrganizationById(orgId);
  const page = await loadSiteAssistantPage(orgId, body.context?.pageId);
  const providerConfig = { ...baseProviderConfig, model: modelDescriptor.backendModelId };
  const modelName = providerConfig.model || providerConfig.provider;
  const contextText = buildSiteAssistantContextMessage({ organizationName: organization?.name ?? '', page });
  const convertedMessages = sanitizeDanglingToolCalls(await convertToModelMessages(body.messages as UIMessage[]));
  const contextMessage = { role: 'user' as const, content: [{ type: 'text' as const, text: contextText }] };

  let completedStepCount = 0;

  const result = streamText({
    model: createModel(providerConfig),
    maxRetries: 2,
    system: buildSiteAssistantSystemPrompt(),
    messages: [contextMessage, ...convertedMessages],
    tools: buildSiteAgentTools(orgId, userId),
    stopWhen: stepCountIs(SITE_ASSISTANT_MAX_STEPS),
    onStepFinish: () => {
      completedStepCount += 1;
    },
    onFinish: async ({ totalUsage }) => {
      const promptTokens = totalUsage?.inputTokens ?? 0;
      const completionTokens = totalUsage?.outputTokens ?? 0;
      const usage = { promptTokens, completionTokens, totalTokens: promptTokens + completionTokens };

      await recordTokenUsage(orgId, userId, UNATTRIBUTED_COURSE_ID, usage, modelName);
    }
  });

  return result.toUIMessageStreamResponse({
    messageMetadata: ({ part }) => {
      if (part.type !== 'finish') return undefined;

      const reachedStepLimit = completedStepCount >= SITE_ASSISTANT_MAX_STEPS && part.finishReason === 'tool-calls';

      return { continuation: reachedStepLimit ? { reason: 'step_limit' as const } : undefined };
    }
  });
}
