import { sql, type SQL } from 'drizzle-orm';

import { DATA_QUERY_SCHEMA, type DataQueryAnchors, type DataQueryDataset } from './catalog';

/** The access set behind each kind of anchor, and the access-set column an anchor column must equal. */
const ACCESS_SETS: Record<keyof DataQueryAnchors, { view: string; key: string; alias: string }> = {
  course: { view: 'access_courses', key: 'id', alias: 'anchor_course' },
  member: { view: 'access_members', key: 'profile_id', alias: 'anchor_member' },
  cohort: { view: 'access_cohorts', key: 'id', alias: 'anchor_cohort' },
  path: { view: 'access_paths', key: 'id', alias: 'anchor_path' }
};

const ANCHOR_ORDER = ['course', 'member', 'cohort', 'path'] as const satisfies ReadonlyArray<keyof DataQueryAnchors>;

const view = (name: string) => sql`${sql.identifier(DATA_QUERY_SCHEMA)}.${sql.identifier(name)}`;

/**
 * The dataset's rows joined again to the access sets on its anchor columns, built from the catalog alone. A view
 * that admits a foreign row still loses it here.
 */
export function anchoredDataset(dataset: DataQueryDataset): SQL {
  const joins = ANCHOR_ORDER.flatMap((kind) => {
    const column = dataset.anchors[kind];
    if (!column) return [];

    const access = ACCESS_SETS[kind];
    return [
      sql` JOIN ${view(access.view)} ${sql.identifier(access.alias)} ON ${sql.identifier(access.alias)}.${sql.identifier(access.key)} = v.${sql.identifier(column)}`
    ];
  });

  return sql`(SELECT v.* FROM ${view(dataset.view)} v${sql.join(joins)})`;
}
