import type {
  TPublicApiDownloadLearningPathCertificateQuery,
  TPublicApiLearningPathMemberParam,
  TPublicApiLearningPathParam,
  TPublicApiListLearningPathCertificatesQuery
} from '@cio/utils/validation/public-api';

import {
  assembleLearningPathMemberCertificateRender,
  listLearningPathCertificatesService
} from '@api/services/learning-path/certificate';
import { generateCertificatePdf, generateCertificatePng } from '@api/utils/certificate';

import { resolveManagedLearningPath } from './members';

/** Pages the certificates issued for the path, valid and revoked; tutors and admins only. */
export async function listPublicApiLearningPathCertificatesService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathParam,
  query: TPublicApiListLearningPathCertificatesQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);

  return listLearningPathCertificatesService(managed.path.id, managed.actorId, managed.orgRoles, query);
}

/** Renders the valid certificate a path member earned as a PDF or PNG; tutors and admins on a certificates plan only. */
export async function downloadPublicApiLearningPathCertificateService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiLearningPathMemberParam,
  query: TPublicApiDownloadLearningPathCertificateQuery
) {
  const managed = await resolveManagedLearningPath(orgId, actorId, params.pathId);
  const renderInput = await assembleLearningPathMemberCertificateRender(
    managed.path.id,
    params.memberId,
    managed.actorId,
    managed.orgRoles
  );

  const file =
    query.format === 'png' ? await generateCertificatePng(renderInput) : await generateCertificatePdf(renderInput);

  return { file, format: query.format, pathName: managed.path.name };
}
