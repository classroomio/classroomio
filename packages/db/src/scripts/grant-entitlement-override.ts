/**
 * Grants an organization extra limit on top of its plan. The grant adds to the plan limit and to any active add-on.
 * With --expires it stops counting at that date; without it, it counts for as long as the organization has an active
 * paid plan. When a grant stops counting, media already stored stays and new uploads are refused again.
 * This script is the only writer of org_entitlement_override: there is no API route for it.
 *
 * Usage:
 *   pnpm db:grant-entitlement -- --org <orgId|siteName> --limit storageBytes --amount 1099511627776 --note "Acme storage deal"           # dry run (default)
 *   pnpm db:grant-entitlement -- --org <orgId|siteName> --limit students --amount 500 --expires 2027-06-30 --note "Pilot with Acme" --execute
 *
 * Limit keys: students, teamMembers, academies, templates, courses, aiTokens, storageBytes,
 * transcriptionMinutes, lessonVideos, lessonVideoAnswers, lessonVideoFollowUps.
 * Grant to the parent organization of an account: children read their parent's grants.
 */
import 'dotenv/config';

import { eq, or } from 'drizzle-orm';

import { PLAN_LIMIT_RESOURCES } from '@cio/utils/plans';

import { db } from '../drizzle';
import { insertOrgEntitlementOverride } from '../queries/limits';
import * as schema from '../schema';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function readArg(flag: string): string {
  const flagIndex = process.argv.indexOf(flag);

  return flagIndex === -1 ? '' : (process.argv[flagIndex + 1] ?? '').trim();
}

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

async function main() {
  const orgRef = readArg('--org');
  const limitKey = readArg('--limit');
  const amount = Number(readArg('--amount'));
  const hasExpiresFlag = process.argv.includes('--expires');
  const expiresArg = readArg('--expires');
  const expiresAt = hasExpiresFlag ? new Date(expiresArg) : null;
  const note = readArg('--note');
  const shouldExecute = process.argv.includes('--execute');

  if (!orgRef || !limitKey || !note || !readArg('--amount')) {
    fail(
      'Usage: pnpm db:grant-entitlement -- --org <orgId|siteName> --limit <key> --amount <n> [--expires <date>] --note <text> [--execute]'
    );
  }

  if (!(PLAN_LIMIT_RESOURCES as readonly string[]).includes(limitKey)) {
    fail(`Unknown limit "${limitKey}". Use one of: ${PLAN_LIMIT_RESOURCES.join(', ')}`);
  }

  if (!Number.isSafeInteger(amount) || amount <= 0) fail('--amount must be a positive integer');
  if (hasExpiresFlag && (!expiresArg || expiresArg.startsWith('--'))) {
    fail('--expires needs a date. Omit the flag to keep the grant while the organization has an active paid plan.');
  }
  if (expiresAt && (Number.isNaN(expiresAt.getTime()) || expiresAt <= new Date())) {
    fail('--expires must be a date in the future');
  }

  const matchOrg = UUID_PATTERN.test(orgRef)
    ? or(eq(schema.organization.id, orgRef), eq(schema.organization.siteName, orgRef))
    : eq(schema.organization.siteName, orgRef);
  const [org] = await db
    .select({
      id: schema.organization.id,
      name: schema.organization.name,
      parentOrganizationId: schema.organization.parentOrganizationId
    })
    .from(schema.organization)
    .where(matchOrg)
    .limit(1);

  if (!org) fail(`No organization found for "${orgRef}"`);
  if (org.parentOrganizationId)
    fail(`"${org.name}" is a child academy. Grant to its parent ${org.parentOrganizationId}.`);

  const grantPeriod = expiresAt ? `until ${expiresAt.toISOString()}` : 'while it has an active paid plan';

  console.log(
    `${shouldExecute ? 'Granting' : 'Would grant'} ${amount} ${limitKey} to ${org.name} (${org.id}) ${grantPeriod}`
  );

  if (!shouldExecute) {
    console.log('Dry run. Re-run with --execute to write the override.');
    process.exit(0);
  }

  const row = await insertOrgEntitlementOverride({
    orgId: org.id,
    limitKey,
    amount,
    expiresAt: expiresAt?.toISOString() ?? null,
    note
  });

  console.log(`Created override ${row?.id}`);
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
