import type {
  TPublicApiCreateCoursesFromScormPackages,
  TPublicApiCreateScormPackage,
  TPublicApiCreateScormPackageVersion,
  TPublicApiMakeScormPackageVersionCurrent,
  TPublicApiScormPackageParam,
  TPublicApiScormPackagesQuery,
  TPublicApiScormPackageVersionParam
} from '@cio/utils/validation/public-api';
import type { TAsset, TContentPackageUnit, TContentPackageVersion } from '@cio/db/types';

import {
  createScormPackage,
  createScormPackageVersion,
  getScormPackage,
  getScormPackageDownloadUrl,
  makeScormPackageVersionCurrent,
  processScormPackageVersion
} from '@cio/core/services/activity/packages';
import { createCoursesFromPackages } from '@cio/core/services/activity/courses';
import { listOrganizationAssetsService } from '@cio/core/services/assets/assets';
import { assertActivityKindAllowed } from '@api/services/activity/plan';
import { assertAutomationActor, assertOrgAdmin, assertOrgTeamMember, toPublicApiPagination } from '../shared';

export function toPublicScormAsset(asset: TAsset) {
  return {
    id: asset.id,
    title: asset.title,
    description: asset.description,
    status: asset.status,
    byteSize: asset.byteSize,
    createdAt: asset.createdAt,
    updatedAt: asset.updatedAt
  };
}

export function toPublicScormVersion(version: TContentPackageVersion) {
  return {
    id: version.id,
    assetId: version.assetId,
    versionNumber: version.versionNumber,
    isCurrent: version.isCurrent,
    status: version.status,
    format: version.format,
    title: version.title,
    warnings: version.warnings,
    error: version.error,
    zipBytes: version.zipBytes,
    extractedBytes: version.extractedBytes,
    fileCount: version.fileCount,
    contentSha256: version.contentSha256,
    processedAt: version.processedAt,
    replacedAt: version.replacedAt,
    archivedAt: version.archivedAt,
    createdAt: version.createdAt,
    updatedAt: version.updatedAt
  };
}

export function toPublicScormUnit(unit: TContentPackageUnit) {
  return {
    id: unit.id,
    identifier: unit.identifier,
    parentIdentifier: unit.parentIdentifier,
    title: unit.title,
    position: unit.position,
    unitType: unit.unitType,
    masteryScoreRaw: unit.masteryScoreRaw,
    passingScoreScaled: unit.passingScoreScaled,
    completionThreshold: unit.completionThreshold,
    isVisible: unit.isVisible
  };
}

export async function listPublicApiScormPackagesService(
  orgId: string,
  actorId: string | null,
  query: TPublicApiScormPackagesQuery
) {
  await assertOrgTeamMember(orgId, actorId);

  const result = await listOrganizationAssetsService(orgId, {
    page: query.page,
    limit: query.limit,
    kind: 'scorm',
    status: 'active',
    search: query.search,
    includeExternal: true
  });

  return {
    items: result.items.map(toPublicScormAsset),
    pagination: toPublicApiPagination(query.page, query.limit, result.total)
  };
}

export async function getPublicApiScormPackageService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiScormPackageParam
) {
  await assertOrgTeamMember(orgId, actorId);

  const details = await getScormPackage(orgId, params.assetId);

  return {
    asset: toPublicScormAsset(details.asset),
    versions: details.versions.map(toPublicScormVersion),
    currentVersion: details.currentVersion ? toPublicScormVersion(details.currentVersion) : null,
    units: details.units.map(toPublicScormUnit),
    versionStats: details.versionStats,
    usedBy: details.usedBy
  };
}

export async function createPublicApiScormPackageService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateScormPackage
) {
  assertAutomationActor(actorId);
  await assertOrgTeamMember(orgId, actorId);
  await assertActivityKindAllowed(orgId, 'scorm');

  const created = await createScormPackage(orgId, actorId, payload);

  return {
    asset: toPublicScormAsset(created.asset),
    version: toPublicScormVersion(created.version),
    uploadUrl: created.uploadUrl
  };
}

export async function createPublicApiScormPackageVersionService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiScormPackageParam,
  payload: TPublicApiCreateScormPackageVersion
) {
  assertAutomationActor(actorId);
  await assertOrgTeamMember(orgId, actorId);
  await assertActivityKindAllowed(orgId, 'scorm');

  const created = await createScormPackageVersion(orgId, params.assetId, actorId, payload);

  return { unchanged: created.unchanged, version: toPublicScormVersion(created.version), uploadUrl: created.uploadUrl };
}

export async function processPublicApiScormPackageVersionService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiScormPackageVersionParam
) {
  assertAutomationActor(actorId);
  await assertOrgTeamMember(orgId, actorId);
  await assertActivityKindAllowed(orgId, 'scorm');

  const processed = await processScormPackageVersion(orgId, params.assetId, params.versionId, actorId);

  return {
    version: toPublicScormVersion(processed.version),
    jobId: processed.jobId,
    status: processed.status,
    stage: processed.stage
  };
}

export async function makePublicApiScormPackageVersionCurrentService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiScormPackageVersionParam,
  payload: TPublicApiMakeScormPackageVersionCurrent
) {
  await assertOrgTeamMember(orgId, actorId);
  await assertActivityKindAllowed(orgId, 'scorm');

  const result = await makeScormPackageVersionCurrent(orgId, params.assetId, params.versionId, payload);

  return {
    version: toPublicScormVersion(result.version),
    closedAttempts: result.closedAttempts,
    reopenedAttempts: result.reopenedAttempts ?? 0
  };
}

export async function getPublicApiScormPackageDownloadService(
  orgId: string,
  actorId: string | null,
  params: TPublicApiScormPackageParam
) {
  await assertOrgTeamMember(orgId, actorId);

  return getScormPackageDownloadUrl(orgId, params.assetId);
}

export async function createPublicApiCoursesFromScormPackagesService(
  orgId: string,
  actorId: string | null,
  payload: TPublicApiCreateCoursesFromScormPackages
) {
  assertAutomationActor(actorId);
  await assertOrgAdmin(orgId, actorId);
  await assertActivityKindAllowed(orgId, 'scorm');

  return createCoursesFromPackages(orgId, actorId, payload);
}
