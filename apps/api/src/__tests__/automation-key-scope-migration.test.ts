import { describe, expect, it } from 'vitest';

import { DEFAULT_SCOPES } from '@api/services/organization/automation-key';

import {
  findStatement,
  jsonbScopesAfter,
  readMigrationStatements,
  textArrayScopesAfter
} from './fixtures/migration-sql';

/**
 * A scope-backfill migration widens an existing key only when its scope list
 * already matches the MCP default as it stood *before* the new scope was added.
 * So the `@>` list in the SQL has to equal `DEFAULT_SCOPES.mcp` minus the scopes
 * that migration and every later one introduce. If the two drift, the predicate
 * matches nothing and existing keys are silently left without the scope — which
 * only surfaces later, as a 403 on whichever route starts requiring it.
 *
 * `db/learning-path-scope-access.db.test.ts` and `db/site-scope-access.db.test.ts` run the 0065 and
 * 0067 SQL against a real database.
 */
const RETIRED_SCOPES = [
  'course_import:draft:create',
  'course_import:draft:read',
  'course_import:draft:update',
  'course_import:draft:publish'
];

const LEARNING_PATH_SCOPES = ['learning_path:read', 'learning_path:write'];

const SITE_SCOPES = ['site:read', 'site:write'];

// In migration order. A new backfill goes at the end.
const SCOPE_BACKFILLS = [
  {
    tag: '0035_public_api_scopes_and_instance',
    added: [
      'course:submission:read',
      'course:submission:write',
      'course:student:write',
      'audience:read',
      'audience:write',
      'team:read',
      'team:write'
    ],
    retiredInPredicate: RETIRED_SCOPES
  },
  {
    tag: '0041_mcp_key_organization_scopes',
    added: ['organization:read', 'organization:write'],
    retiredInPredicate: RETIRED_SCOPES
  },
  {
    tag: '0045_mcp_key_domain_scope',
    added: ['organization:domain:write'],
    retiredInPredicate: RETIRED_SCOPES
  },
  {
    tag: '0059_learning_paths',
    added: LEARNING_PATH_SCOPES,
    retiredInPredicate: RETIRED_SCOPES
  },
  {
    tag: '0065_learning_path_scope_access',
    added: LEARNING_PATH_SCOPES,
    retiredInPredicate: []
  },
  {
    tag: '0067_site_builder',
    added: SITE_SCOPES,
    retiredInPredicate: []
  }
];

function readMcpKeyBackfill(tag: string): string {
  return findStatement(readMigrationStatements(tag), 'UPDATE "organization_api_key"', `"type" = 'mcp'`);
}

function scopesFirstAddedBy(index: number): string[] {
  const addedBefore = SCOPE_BACKFILLS.slice(0, index).flatMap((backfill) => backfill.added);

  return SCOPE_BACKFILLS[index].added.filter((scope) => !addedBefore.includes(scope));
}

function scopesIntroducedAfter(index: number): string[] {
  return SCOPE_BACKFILLS.flatMap((_, laterIndex) => (laterIndex > index ? scopesFirstAddedBy(laterIndex) : []));
}

describe.each(SCOPE_BACKFILLS.map((backfill, index) => ({ ...backfill, index })))(
  '$tag',
  ({ tag, added, retiredInPredicate, index }) => {
    const statement = readMcpKeyBackfill(tag);
    const introducedLater = scopesIntroducedAfter(index);
    const defaultAfter = [...retiredInPredicate, ...DEFAULT_SCOPES.mcp].filter(
      (scope: string) => !introducedLater.includes(scope)
    );

    it('requires exactly the MCP default set as it stood before the new scopes', () => {
      const required = jsonbScopesAfter(statement, 'AND "scopes" @>');
      const priorDefault = defaultAfter.filter((scope: string) => !added.includes(scope));

      expect(new Set(required)).toEqual(new Set(priorDefault));
    });

    it('adds every scope the default gained, so a new key and a migrated key agree', () => {
      const addedInSql = jsonbScopesAfter(statement, 'SET "scopes" =');
      const required = jsonbScopesAfter(statement, 'AND "scopes" @>');

      expect(new Set(addedInSql)).toEqual(new Set(added));
      expect(new Set([...required, ...addedInSql])).toEqual(new Set(defaultAfter));
    });

    it('only touches mcp keys, leaving public_api:* keys alone', () => {
      expect(statement).toContain(`"type" = 'mcp'`);
    });

    it('skips keys already holding every new scope, so re-running is a no-op', () => {
      expect(statement).toContain(`AND NOT "scopes" @> '${JSON.stringify(added).replace(/","/g, '", "')}'::jsonb`);
    });
  }
);

describe('0065_learning_path_scope_access retired scopes', () => {
  const statements = readMigrationStatements('0065_learning_path_scope_access');
  const removal = findStatement(statements, 'UPDATE "organization_api_key"', 'SET "scopes" = "scopes" -');
  const backfill = findStatement(statements, 'UPDATE "organization_api_key"', `"type" = 'mcp'`);

  it('removes exactly the retired course import scopes from every key', () => {
    expect(textArrayScopesAfter(removal, 'SET "scopes" = "scopes" -')).toEqual(RETIRED_SCOPES);
    expect(textArrayScopesAfter(removal, 'WHERE "scopes" ?|')).toEqual(RETIRED_SCOPES);
  });

  it('removes no scope from the OAuth tables', () => {
    const oauthStatements = statements.filter((statement) => statement.startsWith('UPDATE "oauth_'));

    expect(oauthStatements.length).toBeGreaterThan(0);
    for (const statement of oauthStatements) {
      expect(statement).not.toMatch(/"scopes" -/);
    }
  });

  it('skips keys already holding either learning path scope, so read-only stays read-only', () => {
    expect(textArrayScopesAfter(backfill, 'AND NOT "scopes" ?|')).toEqual(LEARNING_PATH_SCOPES);
  });
});

describe('0067_site_builder', () => {
  const backfill = findStatement(
    readMigrationStatements('0067_site_builder'),
    'UPDATE "organization_api_key"',
    `"type" = 'mcp'`
  );

  it('skips keys already holding either site scope, so read-only stays read-only', () => {
    expect(textArrayScopesAfter(backfill, 'AND NOT "scopes" ?|')).toEqual(SITE_SCOPES);
  });
});

describe('MCP default scope coverage', () => {
  it('gives every default MCP scope to existing keys, in the oldest tracked default or through a backfill', () => {
    const oldestTrackedDefault = jsonbScopesAfter(readMcpKeyBackfill(SCOPE_BACKFILLS[0].tag), 'AND "scopes" @>');
    const backfilled = SCOPE_BACKFILLS.flatMap((backfill) => backfill.added);
    const uncovered = DEFAULT_SCOPES.mcp.filter(
      (scope: string) => !oldestTrackedDefault.includes(scope) && !backfilled.includes(scope)
    );

    expect(uncovered).toEqual([]);
  });
});
