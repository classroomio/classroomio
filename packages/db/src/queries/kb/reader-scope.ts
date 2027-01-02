import { and, eq, inArray, isNotNull, isNull, sql, type SQL } from 'drizzle-orm';
import * as schema from '../../schema';
import type { TKbSpaceVisibility } from '../../types';

/**
 * Who is reading organization pages outside the team editor: an anonymous visitor, a signed-in member of the
 * academy (any role), or the team (admins and tutors).
 */
export type KbReaderScope = 'anonymous' | 'member' | 'team';

const READABLE_SPACE_VISIBILITIES: Record<KbReaderScope, TKbSpaceVisibility[]> = {
  anonymous: ['anyone'],
  member: ['anyone', 'members'],
  team: ['anyone', 'members', 'team']
};

export function kbReaderSpaceVisibilities(scope: KbReaderScope): TKbSpaceVisibility[] {
  return READABLE_SPACE_VISIBILITIES[scope];
}

/**
 * Organization pages the reader may open: in a space the reader's scope covers, not a template, not trashed.
 * Drafts are readable only by the team.
 */
export function kbPageReadableByReaderCondition(scope: KbReaderScope): SQL {
  const visibilities = kbReaderSpaceVisibilities(scope);
  const conditions: SQL[] = [
    eq(schema.kbPage.origin, 'organization'),
    eq(schema.kbPage.isTemplate, false),
    isNull(schema.kbPage.deletedAt),
    isNotNull(schema.kbPage.spaceId),
    sql`EXISTS (
      SELECT 1 FROM ${schema.kbSpace}
      WHERE ${schema.kbSpace.id} = ${schema.kbPage.spaceId}
        AND ${inArray(schema.kbSpace.visibility, visibilities)}
    )`
  ];

  if (scope !== 'team') {
    conditions.push(eq(schema.kbPage.status, 'published'));
  }

  return and(...conditions)!;
}
