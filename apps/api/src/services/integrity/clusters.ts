import {
  getIntegrityOrgSettings,
  listIntegrityChecksForExercise,
  listIntegrityDocumentRefsForExercise
} from '@cio/db/queries/integrity';
import { getOrgIdByCourseId } from '@cio/db/queries/course';
import { INTEGRITY_ENGINE_MAX_CLUSTER_MEMBERS, INTEGRITY_ENGINE_MAX_DOCUMENTS } from '@cio/utils/validation/integrity';
import { getIntegrityEntitlement } from '@cio/core/services/integrity/entitlement';
import { IntegrityEngineError, requestIntegrityClusters } from '@cio/core/services/integrity/engine-client';
import { resolveIntegrityOrgPolicy } from '@cio/core/services/integrity/policy';

import { AppError, ErrorCodes } from '@api/utils/errors';

export type TExerciseClusterStatus = 'ok' | 'not_entitled' | 'engine_not_configured' | 'engine_unavailable';

function groupDocumentsBySubmission(refs: Array<{ submissionId: string; documentId: string }>) {
  const documentIdsBySubmission = new Map<string, string[]>();

  for (const ref of refs) {
    const documentIds = documentIdsBySubmission.get(ref.submissionId) ?? [];
    if (documentIds.length < INTEGRITY_ENGINE_MAX_DOCUMENTS) documentIds.push(ref.documentId);
    documentIdsBySubmission.set(ref.submissionId, documentIds);
  }

  return [...documentIdsBySubmission.entries()]
    .slice(0, INTEGRITY_ENGINE_MAX_CLUSTER_MEMBERS)
    .map(([key, documentIds]) => ({ key, documentIds }));
}

/**
 * Groups of an exercise's submissions that share matched passages, with the shared words between each pair.
 * Computed by the engine on request; never crosses organizations.
 */
export async function getExerciseOriginalityClusters(courseId: string, exerciseId: string) {
  const orgId = await getOrgIdByCourseId(courseId);
  if (!orgId) throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);

  const entitlement = await getIntegrityEntitlement(orgId);
  const respond = (status: TExerciseClusterStatus, clusters: TExerciseCluster[] = []) => ({
    entitlement,
    status,
    clusters
  });

  if (!entitlement.entitled) return respond('not_entitled');
  if (!entitlement.engineConfigured) return respond('engine_not_configured');

  const [refs, rows, orgSettings] = await Promise.all([
    listIntegrityDocumentRefsForExercise(orgId, exerciseId),
    listIntegrityChecksForExercise(exerciseId),
    getIntegrityOrgSettings(orgId)
  ]);
  const members = groupDocumentsBySubmission(refs);
  if (members.length < 2) return respond('ok');

  const orgPolicy = resolveIntegrityOrgPolicy(orgSettings);
  let engineClusters;
  try {
    const response = await requestIntegrityClusters({
      tenantId: orgId,
      members,
      minMatchWords: orgPolicy.minMatchWords,
      paraphrase: orgPolicy.paraphraseEnabled
    });
    engineClusters = response.clusters;
  } catch (error) {
    if (error instanceof IntegrityEngineError) return respond('engine_unavailable');
    throw error;
  }

  const rowBySubmissionId = new Map(rows.map((row) => [row.submissionId, row]));
  const memberKeys = new Set(members.map((member) => member.key));
  const clusters = engineClusters.flatMap((cluster, index) => {
    const clusterMembers = cluster.members.filter((key) => memberKeys.has(key));
    if (clusterMembers.length < 2) return [];

    const memberSet = new Set(clusterMembers);
    const edges = cluster.edges
      .filter((edge) => memberSet.has(edge.a) && memberSet.has(edge.b) && edge.a !== edge.b)
      .map((edge) => ({
        sourceSubmissionId: edge.a,
        targetSubmissionId: edge.b,
        sharedWords: edge.sharedWords,
        matchTypes: edge.matchTypes
      }));

    const sharedWords = edges.reduce((sum, edge) => sum + edge.sharedWords, 0);

    return [
      {
        id: `cluster-${index + 1}`,
        size: clusterMembers.length,
        sharedWords,
        members: clusterMembers.map((submissionId) => {
          const row = rowBySubmissionId.get(submissionId);

          return {
            submissionId,
            studentName: row?.studentName ?? null,
            similarityPercent: row?.similarityPercent ?? null,
            paraphrasePercent: row?.paraphrasePercent ?? null,
            reviewStatus: row?.reviewStatus ?? null
          };
        }),
        edges
      }
    ];
  });

  return respond('ok', clusters);
}

export type TExerciseCluster = {
  id: string;
  size: number;
  sharedWords: number;
  members: Array<{
    submissionId: string;
    studentName: string | null;
    similarityPercent: number | null;
    paraphrasePercent: number | null;
    reviewStatus: string | null;
  }>;
  edges: Array<{
    sourceSubmissionId: string;
    targetSubmissionId: string;
    sharedWords: number;
    matchTypes: Array<'identical' | 'minor' | 'paraphrase'>;
  }>;
};
