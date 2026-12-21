import * as schema from '@db/schema';

import { and, count, eq, gte, inArray, sql } from 'drizzle-orm';

import { ROLE } from '@cio/utils/constants';
import { startOfCurrentMonthUtc as startOfCurrentMonth } from '@cio/utils/functions';
import { db } from '@cio/db/drizzle';
import { listOrganizationActivity } from '@cio/db/queries/account';
import { listAccountOrgIdsFor } from '@cio/db/queries/limits';
import { getStudentSeatState } from '@cio/core/services/organization/effective-limits';

export type AccountUsage = {
  organizationCount: number;
  learnerCount: number;
  learnerLimit: number | null;
  tokensUsedThisMonth: number;
  perOrganization: Array<{
    orgId: string;
    learnerCount: number;
    courseCount: number;
    lastActiveAt: string | null;
    tokensUsedThisMonth: number;
  }>;
};

export async function getAccountUsage(primaryOrgId: string): Promise<AccountUsage> {
  const orgIds = await listAccountOrgIdsFor(primaryOrgId);
  if (orgIds.length === 0) {
    return { organizationCount: 0, learnerCount: 0, learnerLimit: null, tokensUsedThisMonth: 0, perOrganization: [] };
  }

  const since = startOfCurrentMonth().toISOString();

  const [learnerRows, tokenRows, activityRows, seats] = await Promise.all([
    db
      .select({
        organizationId: schema.organizationmember.organizationId,
        c: count()
      })
      .from(schema.organizationmember)
      .where(
        and(
          inArray(schema.organizationmember.organizationId, orgIds),
          eq(schema.organizationmember.roleId, ROLE.STUDENT)
        )
      )
      .groupBy(schema.organizationmember.organizationId),
    db
      .select({
        orgId: schema.aiTokenUsage.orgId,
        tokens: sql<number>`COALESCE(SUM(COALESCE(${schema.aiTokenUsage.costUnits}, ${schema.aiTokenUsage.promptTokens} + ${schema.aiTokenUsage.completionTokens})), 0)`
      })
      .from(schema.aiTokenUsage)
      .where(and(inArray(schema.aiTokenUsage.orgId, orgIds), gte(schema.aiTokenUsage.createdAt, since)))
      .groupBy(schema.aiTokenUsage.orgId),
    listOrganizationActivity(orgIds),
    getStudentSeatState(primaryOrgId)
  ]);

  const activityByOrg = new Map(activityRows.map((row) => [row.organizationId, row]));

  const learnerByOrg = new Map<string, number>();
  for (const row of learnerRows) {
    learnerByOrg.set(row.organizationId, row.c);
  }

  const tokensByOrg = new Map<string, number>();
  for (const row of tokenRows) {
    if (row.orgId) tokensByOrg.set(row.orgId, Number(row.tokens) || 0);
  }

  const perOrganization = orgIds.map((orgId) => ({
    orgId,
    learnerCount: learnerByOrg.get(orgId) ?? 0,
    courseCount: activityByOrg.get(orgId)?.courseCount ?? 0,
    lastActiveAt: activityByOrg.get(orgId)?.lastActiveAt ?? null,
    tokensUsedThisMonth: tokensByOrg.get(orgId) ?? 0
  }));

  const learnerCount = perOrganization.reduce((sum, row) => sum + row.learnerCount, 0);
  const tokensUsedThisMonth = perOrganization.reduce((sum, row) => sum + row.tokensUsedThisMonth, 0);

  return {
    organizationCount: orgIds.length,
    learnerCount,
    learnerLimit: Number.isFinite(seats.limit) ? seats.limit : null,
    tokensUsedThisMonth,
    perOrganization
  };
}
