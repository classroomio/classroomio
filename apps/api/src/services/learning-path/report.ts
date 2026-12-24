import { throwAsInternal } from '@api/utils/errors';
import { listLiveMemberSources, listPathReportRows, type TMemberSourceLabel } from '@cio/db/queries/learning-path';
import { toExportMatrix, type ExportDocument } from '@cio/utils/export';

import { assertCanManageLearningPath, resolveLearningPath } from './learning-path';

/** A timestamp as ISO 8601 in UTC, so spreadsheets and scripts read one format. */
function toIsoCell(value: string | null): string {
  return value ? new Date(value).toISOString() : '';
}

/** Readable enrollment sources, e.g. "Direct; Cohort: Sales onboarding". */
function describeSources(sources: TMemberSourceLabel[]): string {
  return sources
    .map((source) => {
      if (source.source !== 'RULE') return source.source;
      if (source.ruleKind === 'ALL_LEARNERS') return 'ALL_LEARNERS';

      return `COHORT:${source.cohortName ?? source.cohortId ?? ''}`;
    })
    .join('; ');
}

/**
 * The path report: one row per student and visible course with status, completion, due date,
 * overdue and requirement blocks, plus how each student was enrolled.
 */
export async function getPathReportService(pathId: string, userId: string, orgRoles?: Record<string, number>) {
  try {
    const path = await resolveLearningPath(pathId);
    await assertCanManageLearningPath(path, userId, orgRoles);

    const rows = await listPathReportRows(path.id);
    const sourcesByMember = await listLiveMemberSources([...new Set(rows.map((row) => row.memberId))]);

    return {
      path: { id: path.id, publicId: path.publicId, name: path.name },
      rows: rows.map((row) => ({ ...row, sources: sourcesByMember.get(row.memberId) ?? [] }))
    };
  } catch (error) {
    throwAsInternal(error, 'Failed to build the learning path report');
  }
}

/** The path report as CSV, named after the path. */
export async function exportPathReportCsvService(pathId: string, userId: string, orgRoles?: Record<string, number>) {
  const report = await getPathReportService(pathId, userId, orgRoles);
  type TRow = (typeof report.rows)[number];

  const document: ExportDocument<TRow> = {
    filename: 'learning-path-report',
    title: report.path.name,
    columns: [
      { key: 'profileId', header: 'profileId', value: (row) => row.profileId },
      { key: 'name', header: 'name', value: (row) => row.fullName ?? '' },
      { key: 'email', header: 'email', value: (row) => row.email ?? '' },
      { key: 'enrolledVia', header: 'enrolledVia', value: (row) => describeSources(row.sources) },
      { key: 'enrolledAt', header: 'enrolledAt', value: (row) => toIsoCell(row.enrolledAt) },
      { key: 'pathStatus', header: 'pathStatus', value: (row) => row.pathStatus },
      { key: 'pathCompletedAt', header: 'pathCompletedAt', value: (row) => toIsoCell(row.pathCompletedAt) },
      { key: 'coursePosition', header: 'coursePosition', value: (row) => row.coursePosition ?? '' },
      { key: 'courseTitle', header: 'courseTitle', value: (row) => row.courseTitle },
      { key: 'requirement', header: 'requirement', value: (row) => row.requirementKind },
      { key: 'courseStatus', header: 'courseStatus', value: (row) => row.courseStatus },
      { key: 'progressPercent', header: 'progressPercent', value: (row) => row.progressPercent },
      { key: 'completedAt', header: 'completedAt', value: (row) => toIsoCell(row.completedAt) },
      { key: 'dueAt', header: 'dueAt', value: (row) => toIsoCell(row.dueAt) },
      { key: 'overdue', header: 'overdue', value: (row) => (row.isOverdue ? 'yes' : 'no') },
      { key: 'blocked', header: 'blocked', value: (row) => (row.isBlocked ? 'yes' : 'no') }
    ],
    rows: report.rows
  };

  const { head, body } = toExportMatrix(document);
  const quote = (cell: string | number) => `"${String(cell).replaceAll('"', '""')}"`;
  const csv = [head, ...body].map((row) => row.map(quote).join(',')).join('\r\n');
  const slug =
    report.path.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'learning-path';

  return { fileName: `${slug}-report.csv`, mimeType: 'text/csv' as const, csv };
}
