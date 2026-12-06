import { sql, type SQL } from 'drizzle-orm';

import { DATA_QUERY_SCHEMA, type DataQueryDataset } from './catalog';

const accessView = (name: string) => sql`${sql.identifier(DATA_QUERY_SCHEMA)}.${sql.identifier(name)}`;

/**
 * The dataset's rows joined again to the access sets on its anchor columns, built from the catalog alone. A view
 * that admits a foreign row still loses it here.
 */
export function anchoredDataset(dataset: DataQueryDataset): SQL {
  const joins: SQL[] = [];

  if (dataset.anchors.course) {
    joins.push(
      sql` JOIN ${accessView('access_courses')} anchor_course ON anchor_course.id = v.${sql.identifier(dataset.anchors.course)}`
    );
  }

  if (dataset.anchors.member) {
    joins.push(
      sql` JOIN ${accessView('access_members')} anchor_member ON anchor_member.profile_id = v.${sql.identifier(dataset.anchors.member)}`
    );
  }

  return sql`(SELECT v.* FROM ${accessView(dataset.view)} v${sql.join(joins)})`;
}
