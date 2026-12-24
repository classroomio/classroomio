--> Learning paths v2: per-course requirements, hide, due dates and reminders, group enrolment with
--> per-member sources, pause, unlisted paths, topics, duration, authors and cover alt text.
--> Statements are idempotent so a partially applied run converges.
DO $$ BEGIN
  CREATE TYPE "public"."LEARNING_PATH_COURSE_DUE_KIND" AS ENUM('none', 'absolute', 'relative_to_enrolment', 'relative_to_unlock');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."LEARNING_PATH_ENROLLMENT_RULE_KIND" AS ENUM('COHORT', 'ALL_LEARNERS');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
DO $$ BEGIN
  CREATE TYPE "public"."LEARNING_PATH_MEMBER_SOURCE" AS ENUM('DIRECT', 'INVITE_LINK', 'SELF_ENROLL', 'RULE');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;--> statement-breakpoint
ALTER TABLE "course" ADD COLUMN IF NOT EXISTS "banner_image_alt" text;--> statement-breakpoint
ALTER TABLE "course" ADD COLUMN IF NOT EXISTS "estimated_minutes" integer;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "cover_image_alt" text;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "is_private" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "paused_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "show_authors" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "show_duration" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "duration_minutes_override" integer;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "reminder_days_before" jsonb DEFAULT '[7,1]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "overdue_reminder_every_days" integer DEFAULT 7 NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "overdue_reminder_limit" integer DEFAULT 4 NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "requirement" jsonb DEFAULT '{"kind":"course_completion"}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "is_active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
--> Existing slots became available when they were added, not when this migration ran.
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "active_since" timestamp with time zone;--> statement-breakpoint
UPDATE "learning_path_course" SET "active_since" = "added_at" WHERE "active_since" IS NULL;--> statement-breakpoint
ALTER TABLE "learning_path_course" ALTER COLUMN "active_since" SET DEFAULT now();--> statement-breakpoint
ALTER TABLE "learning_path_course" ALTER COLUMN "active_since" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "due_kind" "LEARNING_PATH_COURSE_DUE_KIND" DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "due_date" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path_course" ADD COLUMN IF NOT EXISTS "due_days" integer;--> statement-breakpoint
ALTER TABLE "learning_path_member_course" ADD COLUMN IF NOT EXISTS "opened_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path_member_course" ADD COLUMN IF NOT EXISTS "due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path_member_course" ADD COLUMN IF NOT EXISTS "last_reminder_sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path_member_course" ADD COLUMN IF NOT EXISTS "last_reminder_kind" varchar;--> statement-breakpoint
ALTER TABLE "learning_path_member_course" ADD COLUMN IF NOT EXISTS "overdue_reminder_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_learning_path_member_course_due_at_open" ON "learning_path_member_course" USING btree ("due_at") WHERE "learning_path_member_course"."due_at" IS NOT NULL AND "learning_path_member_course"."completed_at" IS NULL;--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "learning_path_enrollment_rule" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learning_path_id" uuid NOT NULL,
	"kind" "LEARNING_PATH_ENROLLMENT_RULE_KIND" NOT NULL,
	"cohort_id" uuid,
	"send_welcome_email" boolean DEFAULT false NOT NULL,
	"created_by_profile_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"removed_at" timestamp with time zone,
	CONSTRAINT "learning_path_enrollment_rule_cohort_check" CHECK (("learning_path_enrollment_rule"."kind" = 'COHORT') = ("learning_path_enrollment_rule"."cohort_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "learning_path_member_source" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"learning_path_member_id" uuid NOT NULL,
	"source" "LEARNING_PATH_MEMBER_SOURCE" NOT NULL,
	"rule_id" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	CONSTRAINT "learning_path_member_source_rule_check" CHECK (("learning_path_member_source"."source" = 'RULE') = ("learning_path_member_source"."rule_id" IS NOT NULL))
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "learning_path_tag_assignment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag_id" uuid NOT NULL,
	"learning_path_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "learning_path_tag_assignment_tag_path_key" UNIQUE("tag_id","learning_path_id")
);
--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" DROP CONSTRAINT IF EXISTS "learning_path_enrollment_rule_learning_path_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" ADD CONSTRAINT "learning_path_enrollment_rule_learning_path_id_fkey" FOREIGN KEY ("learning_path_id") REFERENCES "public"."learning_path"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" DROP CONSTRAINT IF EXISTS "learning_path_enrollment_rule_cohort_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" ADD CONSTRAINT "learning_path_enrollment_rule_cohort_id_fkey" FOREIGN KEY ("cohort_id") REFERENCES "public"."cohort"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" DROP CONSTRAINT IF EXISTS "learning_path_enrollment_rule_created_by_profile_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_enrollment_rule" ADD CONSTRAINT "learning_path_enrollment_rule_created_by_profile_id_fkey" FOREIGN KEY ("created_by_profile_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_member_source" DROP CONSTRAINT IF EXISTS "learning_path_member_source_member_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_member_source" ADD CONSTRAINT "learning_path_member_source_member_id_fkey" FOREIGN KEY ("learning_path_member_id") REFERENCES "public"."learning_path_member"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_member_source" DROP CONSTRAINT IF EXISTS "learning_path_member_source_rule_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_member_source" ADD CONSTRAINT "learning_path_member_source_rule_id_fkey" FOREIGN KEY ("rule_id") REFERENCES "public"."learning_path_enrollment_rule"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_tag_assignment" DROP CONSTRAINT IF EXISTS "learning_path_tag_assignment_tag_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_tag_assignment" ADD CONSTRAINT "learning_path_tag_assignment_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_tag_assignment" DROP CONSTRAINT IF EXISTS "learning_path_tag_assignment_learning_path_id_fkey";--> statement-breakpoint
ALTER TABLE "learning_path_tag_assignment" ADD CONSTRAINT "learning_path_tag_assignment_learning_path_id_fkey" FOREIGN KEY ("learning_path_id") REFERENCES "public"."learning_path"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_learning_path_enrollment_rule_all_learners_live" ON "learning_path_enrollment_rule" USING btree ("learning_path_id") WHERE "learning_path_enrollment_rule"."kind" = 'ALL_LEARNERS' AND "learning_path_enrollment_rule"."removed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_learning_path_enrollment_rule_cohort_live" ON "learning_path_enrollment_rule" USING btree ("learning_path_id","cohort_id") WHERE "learning_path_enrollment_rule"."kind" = 'COHORT' AND "learning_path_enrollment_rule"."removed_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_learning_path_enrollment_rule_cohort_id" ON "learning_path_enrollment_rule" USING btree ("cohort_id") WHERE "learning_path_enrollment_rule"."removed_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_learning_path_member_source_live_kind" ON "learning_path_member_source" USING btree ("learning_path_member_id","source") WHERE "learning_path_member_source"."revoked_at" IS NULL AND "learning_path_member_source"."source" <> 'RULE';--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "idx_learning_path_member_source_live_rule" ON "learning_path_member_source" USING btree ("learning_path_member_id","rule_id") WHERE "learning_path_member_source"."revoked_at" IS NULL AND "learning_path_member_source"."source" = 'RULE';--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_learning_path_member_source_rule_id" ON "learning_path_member_source" USING btree ("rule_id") WHERE "learning_path_member_source"."revoked_at" IS NULL;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_learning_path_tag_assignment_learning_path_id" ON "learning_path_tag_assignment" USING btree ("learning_path_id");--> statement-breakpoint
--> Every member enrolled before sources existed counts as added directly.
INSERT INTO "learning_path_member_source" ("learning_path_member_id", "source", "granted_at")
SELECT "member"."id", 'DIRECT', "member"."enrolled_at"
FROM "learning_path_member" AS "member"
WHERE "member"."removed_at" IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM "learning_path_member_source" AS "existing"
    WHERE "existing"."learning_path_member_id" = "member"."id" AND "existing"."revoked_at" IS NULL
  );
