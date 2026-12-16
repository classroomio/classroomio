import { createHash, randomUUID } from 'node:crypto';

import {
  deleteIntegrityDocumentsExcept,
  getExerciseLineageRootId,
  getIntegrityCheckById,
  getIntegrityExerciseSettings,
  getIntegrityOrgSettings,
  getIntegritySubmissionContext,
  markIntegrityCheckDispatched,
  markIntegrityCheckFailed,
  markIntegrityCheckSkipped,
  requeueIntegrityCheckRun,
  upsertIntegrityDocument,
  type TIntegritySubmissionContext
} from '@cio/db/queries/integrity';
import {
  INTEGRITY_ENGINE_CONTRACT_VERSION,
  INTEGRITY_ENGINE_MAX_DOCUMENTS,
  INTEGRITY_ENGINE_MAX_TEXT_LENGTH,
  type TIntegrityCheckWebStatus,
  type TIntegrityEngineDocument
} from '@cio/utils/validation/integrity';
import { INTEGRITY_WEB_MAX_QUERIES_PER_CHECK, INTEGRITY_WEB_QUERY_COST_UNITS } from '@cio/utils/plans';
import { QUESTION_TYPE_IDS } from '@cio/question-types';

import { getTokenBalance } from '../agent/usage';

import { countIntegrityWords, extractIntegrityAnswerText, htmlToIntegrityText } from './answer-text';
import { IntegrityEngineError, getIntegrityCallbackUrl, submitIntegrityCheck } from './engine-client';
import { mintIntegrityJobToken } from './engine-token';
import { getIntegrityEntitlement } from './entitlement';
import {
  resolveIntegrityExercisePolicy,
  resolveIntegrityOrgPolicy,
  type TIntegrityExercisePolicy,
  type TIntegrityOrgPolicy
} from './policy';

const MIN_WORDS_SHORT_ANSWER = 25;
const MIN_WORDS_OTHER = 8;

export type TIntegrityDispatchOutcome =
  | { status: 'dispatched'; runId: string; documents: number }
  | { status: 'skipped'; reason: string }
  | { status: 'failed'; errorCode: string }
  | { status: 'ignored'; reason: string };

function contentHash(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function authorKeyFor(orgId: string, context: TIntegritySubmissionContext): string {
  const author = context.studentProfileId ?? `submission:${context.submissionId}`;

  return createHash('sha256').update(`${orgId}:${author}`).digest('hex').slice(0, 32);
}

function buildReferenceTexts(context: TIntegritySubmissionContext, referenceText: string | null): string[] {
  const exerciseText = [context.exercise.title, htmlToIntegrityText(context.exercise.description ?? '')]
    .filter((part) => part.trim().length > 0)
    .join('\n');
  const questionTitles = context.questions.map((question) => htmlToIntegrityText(question.title)).join('\n');

  return [exerciseText, questionTitles, referenceText ?? ''].filter((text) => text.trim().length > 0);
}

async function collectDocuments(context: TIntegritySubmissionContext, indexed: boolean) {
  const questionTypeById = new Map(context.questions.map((question) => [question.id, question.questionTypeId]));
  const documents: Array<{ id: string; text: string }> = [];

  for (const answer of context.answers) {
    if (documents.length >= INTEGRITY_ENGINE_MAX_DOCUMENTS) break;

    const extracted = await extractIntegrityAnswerText(answer.answerData, context.orgId);
    if (!extracted) continue;

    const text = extracted.text.slice(0, INTEGRITY_ENGINE_MAX_TEXT_LENGTH);
    const wordCount = countIntegrityWords(text);
    const minWords =
      questionTypeById.get(answer.questionId) === QUESTION_TYPE_IDS.SHORT_ANSWER
        ? MIN_WORDS_SHORT_ANSWER
        : MIN_WORDS_OTHER;
    if (wordCount < minWords) continue;

    const document = await upsertIntegrityDocument({
      orgId: context.orgId,
      submissionId: context.submissionId,
      questionId: answer.questionId,
      sourceKind: extracted.sourceKind,
      text,
      wordCount,
      contentHash: contentHash(text),
      indexed
    });
    documents.push({ id: document.id, text });
  }

  return documents;
}

function buildCorpusKeys(rootExerciseId: string, policy: TIntegrityOrgPolicy) {
  const lineageKey = `lineage:${rootExerciseId}`;

  return {
    corpusKeys: [lineageKey, 'org'],
    searchKeys: policy.corpusScope === 'org' ? ['org'] : [lineageKey]
  };
}

type TWebPlan = { maxQueries: number | null; status: TIntegrityCheckWebStatus | null };

/**
 * Web sources run only when the exercise allows them and the organization holds enough AI credits for
 * the most queries one check may make; otherwise the check runs without them.
 */
async function planWebSources(orgId: string, policy: TIntegrityExercisePolicy): Promise<TWebPlan> {
  if (!policy.webSourcesEnabled) return { maxQueries: null, status: null };

  const balance = await getTokenBalance(orgId);
  const neededUnits = INTEGRITY_WEB_MAX_QUERIES_PER_CHECK * INTEGRITY_WEB_QUERY_COST_UNITS;
  if (balance.remaining < neededUnits) return { maxQueries: null, status: 'insufficient_credits' };

  return { maxQueries: INTEGRITY_WEB_MAX_QUERIES_PER_CHECK, status: null };
}

/**
 * Extracts the submission's text, stores it as integrity documents and hands the check to the engine.
 * Throws `IntegrityEngineError` when the engine is temporarily unavailable so the job retries.
 */
export async function dispatchIntegrityCheck(
  checkId: string,
  organizationId: string
): Promise<TIntegrityDispatchOutcome> {
  const check = await getIntegrityCheckById(checkId);
  if (!check || check.orgId !== organizationId) return { status: 'ignored', reason: 'check_not_found' };

  if (check.status !== 'queued') return { status: 'ignored', reason: `check_${check.status}` };

  const entitlement = await getIntegrityEntitlement(check.orgId);
  if (!entitlement.entitled) {
    await markIntegrityCheckSkipped(check.id, 'not_entitled');
    return { status: 'skipped', reason: 'not_entitled' };
  }

  if (!entitlement.engineConfigured) {
    await markIntegrityCheckSkipped(check.id, 'engine_not_configured');
    return { status: 'skipped', reason: 'engine_not_configured' };
  }

  const callbackUrl = getIntegrityCallbackUrl();
  if (!callbackUrl) {
    await markIntegrityCheckFailed(check.id, 'callback_url_missing', null);
    return { status: 'failed', errorCode: 'callback_url_missing' };
  }

  const context = await getIntegritySubmissionContext(check.submissionId);
  if (!context || context.orgId !== check.orgId) return { status: 'ignored', reason: 'submission_not_found' };

  const [orgSettings, exerciseSettings, rootExerciseId] = await Promise.all([
    getIntegrityOrgSettings(check.orgId),
    getIntegrityExerciseSettings(check.exerciseId),
    getExerciseLineageRootId(check.exerciseId)
  ]);
  const orgPolicy = resolveIntegrityOrgPolicy(orgSettings);
  const exercisePolicy = resolveIntegrityExercisePolicy(orgPolicy, exerciseSettings);
  if (check.trigger !== 'recheck' && !exercisePolicy.enabled) {
    await markIntegrityCheckSkipped(check.id, 'disabled');
    return { status: 'skipped', reason: 'disabled' };
  }

  const documents = await collectDocuments(context, exercisePolicy.indexSubmissions);
  const keptDocumentIds = documents.map((document) => document.id);
  await deleteIntegrityDocumentsExcept(context.submissionId, keptDocumentIds);

  if (documents.length === 0) {
    await markIntegrityCheckSkipped(check.id, 'no_text');
    return { status: 'skipped', reason: 'no_text' };
  }

  const runId = randomUUID();
  const token = mintIntegrityJobToken({ checkId: check.id, organizationId: check.orgId, runId });
  if (!token) {
    await markIntegrityCheckFailed(check.id, 'callback_secret_missing', null);
    return { status: 'failed', errorCode: 'callback_secret_missing' };
  }

  const authorKey = authorKeyFor(check.orgId, context);
  const keys = buildCorpusKeys(rootExerciseId, orgPolicy);
  const engineDocuments: TIntegrityEngineDocument[] = documents.map((document) => ({
    id: document.id,
    text: document.text,
    authorKey,
    groupKey: context.submissionId,
    corpusKeys: keys.corpusKeys,
    searchKeys: keys.searchKeys,
    index: exercisePolicy.indexSubmissions
  }));

  const webPlan = await planWebSources(check.orgId, exercisePolicy);
  const webSources = webPlan.maxQueries === null ? null : { maxQueries: webPlan.maxQueries };

  const claimed = await markIntegrityCheckDispatched(check.id, runId, {
    webStatus: webPlan.status,
    webMaxQueries: webPlan.maxQueries
  });
  if (!claimed) return { status: 'ignored', reason: 'check_claimed' };

  try {
    await submitIntegrityCheck({
      tenantId: check.orgId,
      checkId: check.id,
      runId,
      documents: engineDocuments,
      exclusions: {
        referenceTexts: buildReferenceTexts(context, exercisePolicy.referenceText),
        excludeQuotes: orgPolicy.excludeQuotes,
        excludeBibliography: orgPolicy.excludeBibliography,
        minMatchWords: orgPolicy.minMatchWords
      },
      callback: { url: callbackUrl, token },
      contractVersion: INTEGRITY_ENGINE_CONTRACT_VERSION,
      options: { paraphrase: orgPolicy.paraphraseEnabled, webSources }
    });
  } catch (error) {
    if (error instanceof IntegrityEngineError && !error.retryable) {
      await markIntegrityCheckFailed(check.id, 'engine_rejected', runId);
      return { status: 'failed', errorCode: 'engine_rejected' };
    }

    const requeued = await requeueIntegrityCheckRun(check.id, runId);
    if (!requeued) return { status: 'dispatched', runId, documents: documents.length };

    throw error;
  }

  return { status: 'dispatched', runId, documents: documents.length };
}
