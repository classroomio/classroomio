--> Login rows now record the organization the learner was active in, so org-facing reports stop showing activity
--> from another organization. Rows written at sign-in keep a NULL organization and only feed the user's own streak.
ALTER TABLE "analytics_login_events" ADD COLUMN IF NOT EXISTS "organization_id" uuid;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_login_events_organization_id_fkey') THEN
    ALTER TABLE "analytics_login_events"
      ADD CONSTRAINT "analytics_login_events_organization_id_fkey"
      FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE CASCADE;
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "analytics_login_events" DROP CONSTRAINT IF EXISTS "analytics_login_events_user_id_date_unique";--> statement-breakpoint
--> Legacy rows can only be attributed safely when the user belongs to exactly one organization.
UPDATE "analytics_login_events" le
SET "organization_id" = sole."organization_id"
FROM (
  SELECT "profile_id", MIN("organization_id"::text)::uuid AS "organization_id"
  FROM "organizationmember"
  WHERE "profile_id" IS NOT NULL
  GROUP BY "profile_id"
  HAVING COUNT(*) = 1
) sole
WHERE le."user_id" = sole."profile_id"
  AND le."organization_id" IS NULL;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'analytics_login_events_user_org_date_unique') THEN
    ALTER TABLE "analytics_login_events"
      ADD CONSTRAINT "analytics_login_events_user_org_date_unique"
      UNIQUE NULLS NOT DISTINCT ("user_id", "organization_id", "logged_in_date");
  END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_analytics_login_events_org_user_date"
  ON "analytics_login_events" ("organization_id", "user_id", "logged_in_date");
