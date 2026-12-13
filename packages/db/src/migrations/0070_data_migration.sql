ALTER TYPE "COURSE_ENROLLMENT_SOURCE" ADD VALUE IF NOT EXISTS 'MIGRATION';--> statement-breakpoint
ALTER TABLE "course_import_draft" ADD COLUMN IF NOT EXISTS "request_hash" text;--> statement-breakpoint
--> Give existing MCP keys and OAuth connections the migration scopes, following 0065.
-->   - MCP keys holding the full current default gain migration:read and migration:write.
-->   - OAuth connections approved with full access gain both; read-only connections gain migration:read.
-->   - Keys and connections on a narrower custom list, or already holding either migration scope, are left alone.
--> Dynamically registered OAuth clients are raised to today's catalogue plus the migration scopes, so the ceiling
--> never blocks a refresh. The migration scopes stay out of the OAuth scope list until the MCP tools ship, so an
--> OAuth token carries them unused until then. Statements run client, then consent, then refresh token.
UPDATE "organization_api_key"
SET "scopes" = "scopes" || COALESCE((
  SELECT jsonb_agg(scope)
  FROM jsonb_array_elements_text('["migration:read", "migration:write"]'::jsonb) AS scope
  WHERE NOT "organization_api_key"."scopes" ? scope
), '[]'::jsonb)
WHERE "type" = 'mcp'
  AND "scopes" @> '["course:read", "course:write", "course:tag:write", "course:exercise:read", "course:exercise:write", "cohort:read", "cohort:write", "course:member:read", "course:member:write", "course:certificate:read", "course:certificate:write", "analytics:read", "media:write", "course:submission:read", "course:submission:write", "course:student:write", "audience:read", "audience:write", "team:read", "team:write", "organization:read", "organization:write", "organization:domain:write", "learning_path:read", "learning_path:write"]'::jsonb
  AND NOT "scopes" @> '["migration:read", "migration:write"]'::jsonb
  AND NOT "scopes" ?| ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'migration:read', 'migration:write', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'migration:read', 'migration:write', 'offline_access']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['migration:read', 'migration:write']::text[]) AS scope
  WHERE NOT scope = ANY(consent."scopes")
)
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR client."scopes" @> ARRAY['migration:read', 'migration:write']::text[])
  AND consent."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'learning_path:read', 'learning_path:write']::text[]
  AND NOT consent."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND NOT consent."scopes" && ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['migration:read']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR 'migration:read' = ANY(client."scopes"))
  AND consent."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read', 'learning_path:read']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'migration:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'migration:read' = ANY(consent."scopes");--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['migration:read', 'migration:write']::text[]) AS scope
  WHERE NOT scope = ANY(token."scopes")
)
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND consent."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'learning_path:read', 'learning_path:write']::text[]
  AND NOT token."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND NOT token."scopes" && ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['migration:read']::text[]
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND 'migration:read' = ANY(consent."scopes")
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read', 'learning_path:read']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'migration:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'migration:read' = ANY(token."scopes");
