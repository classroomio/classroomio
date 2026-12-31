--> Give existing MCP keys and OAuth connections the learning path scopes.
--> Scope lists are copied onto every grant when it is created, so a new scope reaches no
--> existing key or connection on its own. Access follows what the admin chose:
-->   - MCP keys holding the current pre-learning-path default gain learning_path:read and
-->     learning_path:write. 0059 matched only keys that still held the retired
-->     course_import:draft:* scopes, which skipped keys created after those were retired.
-->   - OAuth connections approved with full access gain both learning path scopes; connections
-->     approved read-only gain learning_path:read only.
-->   - Keys and connections approved for a narrower custom list are left alone, so an admin who
-->     picked specific permissions is never handed new ones. A grant that already holds either
-->     learning path scope is never widened, so a deliberately read-only learning path
-->     selection stays read-only.
--> Dynamically registered OAuth clients store the provider scope list from their registration
--> day as a ceiling that better-auth enforces on authorize and refresh. They are raised to
--> today's list so reconnecting can't fail with invalid_scope. A ceiling grants nothing itself.
--> Statements run client, then consent, then refresh token, keeping
--> refresh token ⊆ consent ⊆ client true after every step. oauth_consent.created_at is never
--> written: tokens issued before it are rejected. Every statement is a no-op on a second run.
UPDATE "organization_api_key"
SET "scopes" = "scopes" || COALESCE((
  SELECT jsonb_agg(scope)
  FROM jsonb_array_elements_text('["learning_path:read", "learning_path:write"]'::jsonb) AS scope
  WHERE NOT "organization_api_key"."scopes" ? scope
), '[]'::jsonb)
WHERE "type" = 'mcp'
  AND "scopes" @> '["course:read", "course:write", "course:tag:write", "course:exercise:read", "course:exercise:write", "cohort:read", "cohort:write", "course:member:read", "course:member:write", "course:certificate:read", "course:certificate:write", "analytics:read", "media:write", "course:submission:read", "course:submission:write", "course:student:write", "audience:read", "audience:write", "team:read", "team:write", "organization:read", "organization:write", "organization:domain:write"]'::jsonb
  AND NOT "scopes" @> '["learning_path:read", "learning_path:write"]'::jsonb
  AND NOT "scopes" ?| ARRAY['learning_path:read', 'learning_path:write']::text[];--> statement-breakpoint
--> The course_import:draft:* scopes were retired in #1556 and no route checks them any more.
--> OAuth tables keep them: better-auth checks refresh token scopes against the client row.
UPDATE "organization_api_key"
SET "scopes" = "scopes" - ARRAY['course_import:draft:create', 'course_import:draft:read', 'course_import:draft:update', 'course_import:draft:publish']::text[]
WHERE "scopes" ?| ARRAY['course_import:draft:create', 'course_import:draft:read', 'course_import:draft:update', 'course_import:draft:publish']::text[];--> statement-breakpoint
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'offline_access']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['learning_path:read', 'learning_path:write']::text[]) AS scope
  WHERE NOT scope = ANY(consent."scopes")
)
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR client."scopes" @> ARRAY['learning_path:read', 'learning_path:write']::text[])
  AND consent."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT consent."scopes" @> ARRAY['learning_path:read', 'learning_path:write']::text[]
  AND NOT consent."scopes" && ARRAY['learning_path:read', 'learning_path:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['learning_path:read']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR 'learning_path:read' = ANY(client."scopes"))
  AND consent."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'learning_path:read' = ANY(consent."scopes");--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['learning_path:read', 'learning_path:write']::text[]) AS scope
  WHERE NOT scope = ANY(token."scopes")
)
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND consent."scopes" @> ARRAY['learning_path:read', 'learning_path:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT token."scopes" @> ARRAY['learning_path:read', 'learning_path:write']::text[]
  AND NOT token."scopes" && ARRAY['learning_path:read', 'learning_path:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['learning_path:read']::text[]
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND 'learning_path:read' = ANY(consent."scopes")
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'learning_path:read' = ANY(token."scopes");
