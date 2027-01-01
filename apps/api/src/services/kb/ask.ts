import { generateKbAskAnswer } from '@cio/core/services/agent/kb-ask-answer';
import { enforceTokenBalance, recordTokenUsage } from '@cio/core/services/agent/usage';
import type { AiUsageSource } from '@cio/db/queries/agent';
import {
  insertKbUnansweredQuestion,
  searchKbPagesForAsk,
  type KbAskCandidate,
  type KbReaderScope
} from '@cio/db/queries/kb';
import { getOrganizationById } from '@cio/db/queries/organization';
import { normalizeKbSiteSettings } from '@cio/utils/validation/kb';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { isKbAskAiEnabled } from '@api/utils/kb-ask-ai';
import { resolveKbReaderScope } from './access';
import { resolveKbSiteReader, type KbReaderOrgRoles } from './site';

const MAX_CANDIDATES = 6;
const MAX_CLOSEST = 3;

export type KbAskPage = {
  id: string;
  title: string;
  slug: string | null;
  icon: string | null;
  spaceName: string | null;
  isDraft: boolean;
};

export type KbAskResult = {
  question: string;
  answered: boolean;
  answer: string | null;
  sources: KbAskPage[];
  closestPages: KbAskPage[];
  supportUrl: string | null;
};

function toAskPage(candidate: KbAskCandidate): KbAskPage {
  return {
    id: candidate.id,
    title: candidate.title,
    slug: candidate.slug,
    icon: candidate.icon,
    spaceName: candidate.spaceName,
    isDraft: candidate.status === 'draft'
  };
}

/**
 * Keeps only citations that point at a given page and renumbers them 1..n in the order the answer first uses them.
 * Returns the rewritten answer and the 0-based candidate index behind each new number.
 */
export function resolveKbAskCitations(
  answer: string,
  citations: number[],
  candidateCount: number
): { text: string; sourceIndexes: number[] } {
  const isValid = (citation: number) => Number.isInteger(citation) && citation >= 1 && citation <= candidateCount;
  const order: number[] = [];

  for (const match of answer.matchAll(/\[(\d+)\]/g)) {
    const citation = Number(match[1]);
    if (isValid(citation) && !order.includes(citation)) {
      order.push(citation);
    }
  }

  if (order.length === 0) {
    for (const citation of citations) {
      if (isValid(citation) && !order.includes(citation)) {
        order.push(citation);
      }
    }
  }

  const text = answer
    .replace(/\[(\d+)\]/g, (marker, value: string) => {
      const position = order.indexOf(Number(value));

      return position >= 0 ? `[${position + 1}]` : '';
    })
    .replace(/[ \t]+([.,;:!?])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  return { text, sourceIndexes: order.map((citation) => citation - 1) };
}

/**
 * Answers a question from the pages `scope` may read, citing them. A question nothing answers is logged for the
 * organization's content gaps. `userId` is the asker when signed in; `includeOwnPages` adds their own private pages.
 * Every model call is recorded against the organization's AI pool under `usage.source`, attributed to `usage.userId`.
 */
export async function answerKbQuestion(params: {
  organizationId: string;
  question: string;
  scope: KbReaderScope;
  userId: string | null;
  includeOwnPages: boolean;
  supportUrl: string | null;
  usage: { source: AiUsageSource; userId: string | null };
}): Promise<KbAskResult> {
  const { organizationId, question, scope, userId, supportUrl, usage } = params;
  const ownerId = params.includeOwnPages ? userId : null;
  const candidates = await searchKbPagesForAsk({ organizationId, question, scope, ownerId, limit: MAX_CANDIDATES });
  const closestPages = scope === 'team' ? candidates.slice(0, MAX_CLOSEST).map(toAskPage) : [];
  const unanswered: KbAskResult = { question, answered: false, answer: null, sources: [], closestPages, supportUrl };

  if (candidates.length === 0) {
    await insertKbUnansweredQuestion({ organizationId, question, readerScope: scope, askedBy: userId });

    return unanswered;
  }

  const modelAnswer = await generateKbAskAnswer(
    question,
    candidates.map((candidate) => ({ title: candidate.title, text: candidate.plainText }))
  );
  await recordTokenUsage(organizationId, usage.userId, null, modelAnswer.usage, modelAnswer.modelName, usage.source);

  const cited = resolveKbAskCitations(modelAnswer.answer, modelAnswer.citations, candidates.length);

  if (!modelAnswer.answered || cited.sourceIndexes.length === 0 || !cited.text) {
    await insertKbUnansweredQuestion({ organizationId, question, readerScope: scope, askedBy: userId });

    return unanswered;
  }

  const sources = cited.sourceIndexes.map((sourceIndex) => toAskPage(candidates[sourceIndex]));

  return { question, answered: true, answer: cited.text, sources, closestPages: [], supportUrl };
}

/** Answers a question for someone in the Knowledge Base app: the team reads drafts and team spaces, members do not. */
export async function askKbService(organizationId: string, userId: string, roleId: number, question: string) {
  await enforceTokenBalance(organizationId);

  return answerKbQuestion({
    organizationId,
    question,
    scope: resolveKbReaderScope(roleId),
    userId,
    includeOwnPages: true,
    supportUrl: null,
    usage: { source: 'kb_ask_team', userId }
  });
}

/**
 * Answers a help-site visitor from the published pages they may read. Throws KB_ASK_DISABLED when the site has
 * Ask AI off, KB_ASK_AI_UNAVAILABLE for a reader outside the organization while the server switch is off, and
 * ORG_NOT_FOUND for an unknown site.
 */
export async function askKbSiteService(
  siteName: string,
  question: string,
  orgRoles: KbReaderOrgRoles,
  userId: string | null
) {
  const reader = await resolveKbSiteReader(siteName, orgRoles);
  if (!reader) {
    throw new AppError('Help center not found', ErrorCodes.ORG_NOT_FOUND, 404);
  }

  const organization = await getOrganizationById(reader.organizationId);
  const siteSettings = normalizeKbSiteSettings(organization?.settings?.kb?.site);

  if (!siteSettings.features.askAi) {
    throw new AppError('Ask AI is off for this help center', ErrorCodes.KB_ASK_DISABLED, 403);
  }

  if (reader.scope === 'anonymous' && !isKbAskAiEnabled()) {
    throw new AppError(
      'Ask AI is temporarily unavailable to visitors who are not signed in',
      ErrorCodes.KB_ASK_AI_UNAVAILABLE,
      403
    );
  }

  await enforceTokenBalance(reader.organizationId);

  return answerKbQuestion({
    organizationId: reader.organizationId,
    question,
    scope: reader.scope,
    userId: reader.scope === 'anonymous' ? null : userId,
    includeOwnPages: false,
    supportUrl: siteSettings.home.supportUrl,
    usage: { source: 'kb_ask_public', userId: null }
  });
}
