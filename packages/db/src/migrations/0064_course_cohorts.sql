ALTER TABLE "course" ADD COLUMN "source_course_id" uuid;--> statement-breakpoint
ALTER TABLE "course" ADD COLUMN "merged_into_course_id" uuid;--> statement-breakpoint
ALTER TABLE "course" ADD CONSTRAINT "course_source_course_id_course_id_fk" FOREIGN KEY ("source_course_id") REFERENCES "public"."course"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "course" ADD CONSTRAINT "course_merged_into_course_id_course_id_fk" FOREIGN KEY ("merged_into_course_id") REFERENCES "public"."course"("id") ON DELETE set null;--> statement-breakpoint
CREATE INDEX "course_source_course_id_idx" ON "course" ("source_course_id") WHERE "source_course_id" is not null;--> statement-breakpoint
CREATE INDEX "course_merged_into_course_id_idx" ON "course" ("merged_into_course_id") WHERE "merged_into_course_id" is not null;--> statement-breakpoint
ALTER TABLE "cohort_course" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "cohort_course" ADD COLUMN "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cohort_course" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "cohort_course" ADD CONSTRAINT "cohort_course_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id");--> statement-breakpoint
CREATE UNIQUE INDEX "cohort_course_group_id_unique" ON "cohort_course" ("group_id") WHERE "group_id" is not null;--> statement-breakpoint
ALTER TABLE "cohort_course" ADD CONSTRAINT "cohort_course_window_order" CHECK ("starts_at" is null or "ends_at" is null or "starts_at" < "ends_at");--> statement-breakpoint
CREATE TABLE "cohort_course_item_override" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "cohort_course_id" uuid NOT NULL,
  "lesson_id" uuid,
  "exercise_id" uuid,
  "lesson_at" timestamp with time zone,
  "call_url" text,
  "recording_url" text,
  "session_duration_minutes" integer,
  "due_by" timestamp with time zone,
  "is_unlocked" boolean,
  "unlock_at" timestamp with time zone,
  "cleared_fields" text[] DEFAULT '{}'::text[] NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "cohort_course_item_override_one_target" CHECK (("lesson_id" is null) <> ("exercise_id" is null))
);--> statement-breakpoint
ALTER TABLE "cohort_course_item_override" ADD CONSTRAINT "cohort_course_item_override_cohort_course_id_fkey" FOREIGN KEY ("cohort_course_id") REFERENCES "public"."cohort_course"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cohort_course_item_override" ADD CONSTRAINT "cohort_course_item_override_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "cohort_course_item_override" ADD CONSTRAINT "cohort_course_item_override_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade;--> statement-breakpoint
CREATE UNIQUE INDEX "cohort_course_item_override_link_lesson_unique" ON "cohort_course_item_override" ("cohort_course_id","lesson_id") WHERE "lesson_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cohort_course_item_override_link_exercise_unique" ON "cohort_course_item_override" ("cohort_course_id","exercise_id") WHERE "exercise_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_cohort_course_item_override_lesson_id" ON "cohort_course_item_override" ("lesson_id") WHERE "lesson_id" is not null;--> statement-breakpoint
CREATE INDEX "idx_cohort_course_item_override_exercise_id" ON "cohort_course_item_override" ("exercise_id") WHERE "exercise_id" is not null;--> statement-breakpoint
ALTER TABLE "lesson_video_progress" ADD COLUMN "group_member_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_video_progress" ADD CONSTRAINT "lesson_video_progress_group_member_id_fkey" FOREIGN KEY ("group_member_id") REFERENCES "public"."groupmember"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "idx_lesson_video_progress_group_member_id" ON "lesson_video_progress" ("group_member_id") WHERE "group_member_id" is not null;--> statement-breakpoint
ALTER TABLE "lesson_completion" ADD COLUMN "group_member_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_completion" ADD CONSTRAINT "lesson_completion_group_member_id_fkey" FOREIGN KEY ("group_member_id") REFERENCES "public"."groupmember"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "idx_lesson_completion_group_member_id" ON "lesson_completion" ("group_member_id") WHERE "group_member_id" is not null;--> statement-breakpoint
ALTER TABLE "course_newsfeed" ADD COLUMN "group_id" uuid;--> statement-breakpoint
ALTER TABLE "course_newsfeed" ADD CONSTRAINT "course_newsfeed_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "public"."group"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "idx_course_newsfeed_course_id_group_id" ON "course_newsfeed" ("course_id","group_id");--> statement-breakpoint
ALTER TABLE "course_invite" ADD COLUMN "cohort_course_id" uuid;--> statement-breakpoint
ALTER TABLE "course_invite" ADD CONSTRAINT "course_invite_cohort_course_id_fkey" FOREIGN KEY ("cohort_course_id") REFERENCES "public"."cohort_course"("id") ON DELETE set null;--> statement-breakpoint
ALTER TABLE "live_session_reminder_delivery" ADD COLUMN "group_member_id" uuid;--> statement-breakpoint
ALTER TABLE "live_session_reminder_delivery" ADD CONSTRAINT "live_session_reminder_delivery_group_member_id_fkey" FOREIGN KEY ("group_member_id") REFERENCES "public"."groupmember"("id") ON DELETE cascade;--> statement-breakpoint
CREATE TABLE "course_merge" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "primary_course_id" uuid NOT NULL,
  "copy_course_ids" uuid[] NOT NULL,
  "plan" jsonb NOT NULL,
  "status" varchar DEFAULT 'PENDING' NOT NULL,
  "progress" jsonb,
  "last_error" text,
  "created_by_profile_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "completed_at" timestamp with time zone,
  "undo_until" timestamp with time zone,
  "reverted_at" timestamp with time zone,
  "reverted_by_profile_id" uuid
);--> statement-breakpoint
ALTER TABLE "course_merge" ADD CONSTRAINT "course_merge_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "course_merge" ADD CONSTRAINT "course_merge_primary_course_id_fkey" FOREIGN KEY ("primary_course_id") REFERENCES "public"."course"("id") ON DELETE cascade;--> statement-breakpoint
ALTER TABLE "course_merge" ADD CONSTRAINT "course_merge_created_by_profile_id_fkey" FOREIGN KEY ("created_by_profile_id") REFERENCES "public"."profile"("id");--> statement-breakpoint
ALTER TABLE "course_merge" ADD CONSTRAINT "course_merge_reverted_by_profile_id_fkey" FOREIGN KEY ("reverted_by_profile_id") REFERENCES "public"."profile"("id");--> statement-breakpoint
CREATE INDEX "idx_course_merge_organization_id" ON "course_merge" ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_course_merge_primary_course_id" ON "course_merge" ("primary_course_id");--> statement-breakpoint
CREATE INDEX "idx_course_merge_copy_course_ids" ON "course_merge" USING gin ("copy_course_ids");--> statement-breakpoint
CREATE TABLE "course_merge_change" (
  "id" bigint PRIMARY KEY GENERATED BY DEFAULT AS IDENTITY (sequence name "course_merge_change_id_seq" INCREMENT BY 1 MINVALUE 1 START WITH 1 CACHE 1),
  "merge_id" uuid NOT NULL,
  "table_name" varchar NOT NULL,
  "row_id" text NOT NULL,
  "column_name" varchar NOT NULL,
  "old_value" jsonb,
  "new_value" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "course_merge_change" ADD CONSTRAINT "course_merge_change_merge_id_fkey" FOREIGN KEY ("merge_id") REFERENCES "public"."course_merge"("id") ON DELETE cascade;--> statement-breakpoint
CREATE INDEX "idx_course_merge_change_merge_id" ON "course_merge_change" ("merge_id");--> statement-breakpoint
CREATE INDEX "idx_course_merge_change_table_row" ON "course_merge_change" ("table_name","row_id");--> statement-breakpoint
--> Backfill 1: a group per cohort link
ALTER TABLE "cohort_course" ADD COLUMN "__new_group_id" uuid DEFAULT gen_random_uuid();--> statement-breakpoint
INSERT INTO "group" ("id", "name", "description", "organization_id")
SELECT cc."__new_group_id", coalesce(ch."name", 'Cohort'), 'Cohort enrollment group', g."organization_id"
FROM "cohort_course" cc
JOIN "course" c ON c."id" = cc."course_id"
JOIN "group" g ON g."id" = c."group_id"
JOIN "cohort" ch ON ch."id" = cc."cohort_id";--> statement-breakpoint
UPDATE "cohort_course" cc SET "group_id" = cc."__new_group_id"
WHERE EXISTS (SELECT 1 FROM "group" g WHERE g."id" = cc."__new_group_id");--> statement-breakpoint
ALTER TABLE "cohort_course" DROP COLUMN "__new_group_id";--> statement-breakpoint
--> Backfill 2: move roster students from Direct into the earliest link group of the course they are on
WITH candidate AS (
  SELECT DISTINCT ON (gm."id") gm."id" AS groupmember_id, cc."group_id" AS link_group_id
  FROM "groupmember" gm
  JOIN "course" c ON c."group_id" = gm."group_id"
  JOIN "cohort_course" cc ON cc."course_id" = c."id" AND cc."group_id" IS NOT NULL
  JOIN "cohort_member" cm ON cm."cohort_id" = cc."cohort_id" AND cm."profile_id" = gm."profile_id" AND cm."role_id" = 3
  WHERE gm."role_id" = 3
  ORDER BY gm."id", cc."added_at", cc."id"
)
UPDATE "groupmember" gm SET "group_id" = candidate.link_group_id
FROM candidate WHERE gm."id" = candidate.groupmember_id;--> statement-breakpoint
--> Students on two linked rosters get an empty enrollment in the other link group
INSERT INTO "groupmember" ("group_id", "role_id", "profile_id", "email")
SELECT cc."group_id", 3, cm."profile_id", cm."email"
FROM "cohort_course" cc
JOIN "cohort_member" cm ON cm."cohort_id" = cc."cohort_id" AND cm."role_id" = 3 AND cm."profile_id" IS NOT NULL
WHERE cc."group_id" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "groupmember" moved
    JOIN "cohort_course" other ON other."group_id" = moved."group_id" AND other."course_id" = cc."course_id"
    WHERE moved."profile_id" = cm."profile_id"
  )
ON CONFLICT DO NOTHING;--> statement-breakpoint
--> Staff stay Direct and also join each link group with their cohort role
INSERT INTO "groupmember" ("group_id", "role_id", "profile_id", "email")
SELECT cc."group_id", cm."role_id", cm."profile_id", cm."email"
FROM "cohort_course" cc
JOIN "cohort_member" cm ON cm."cohort_id" = cc."cohort_id" AND cm."role_id" IN (1, 2) AND cm."profile_id" IS NOT NULL
WHERE cc."group_id" IS NOT NULL
ON CONFLICT DO NOTHING;--> statement-breakpoint
--> Backfill 3: progress rows get the Direct enrollment, else the earliest link's student row (the row moved in Backfill 2)
WITH course_group AS (
  SELECT "id" AS course_id, "group_id", 0::bigint AS position FROM "course" WHERE "group_id" IS NOT NULL
  UNION ALL
  SELECT "course_id", "group_id", row_number() OVER (PARTITION BY "course_id" ORDER BY "added_at", "id")
  FROM "cohort_course" WHERE "group_id" IS NOT NULL
), enrollment AS (
  SELECT DISTINCT ON (lc."id") lc."id" AS row_id, gm."id" AS groupmember_id
  FROM "lesson_completion" lc
  JOIN "lesson" l ON l."id" = lc."lesson_id"
  JOIN course_group cg ON cg.course_id = l."course_id"
  JOIN "groupmember" gm ON gm."group_id" = cg."group_id" AND gm."profile_id" = lc."profile_id"
  WHERE lc."group_member_id" IS NULL
  ORDER BY lc."id", cg.position > 0, gm."role_id" <> 3, cg.position
)
UPDATE "lesson_completion" lc SET "group_member_id" = e.groupmember_id
FROM enrollment e WHERE lc."id" = e.row_id;--> statement-breakpoint
WITH course_group AS (
  SELECT "id" AS course_id, "group_id", 0::bigint AS position FROM "course" WHERE "group_id" IS NOT NULL
  UNION ALL
  SELECT "course_id", "group_id", row_number() OVER (PARTITION BY "course_id" ORDER BY "added_at", "id")
  FROM "cohort_course" WHERE "group_id" IS NOT NULL
), enrollment AS (
  SELECT DISTINCT ON (vp."id") vp."id" AS row_id, gm."id" AS groupmember_id
  FROM "lesson_video_progress" vp
  JOIN "lesson" l ON l."id" = vp."lesson_id"
  JOIN course_group cg ON cg.course_id = l."course_id"
  JOIN "groupmember" gm ON gm."group_id" = cg."group_id" AND gm."profile_id" = vp."profile_id"
  WHERE vp."group_member_id" IS NULL
  ORDER BY vp."id", cg.position > 0, gm."role_id" <> 3, cg.position
)
UPDATE "lesson_video_progress" vp SET "group_member_id" = e.groupmember_id
FROM enrollment e WHERE vp."id" = e.row_id;--> statement-breakpoint
WITH course_group AS (
  SELECT "id" AS course_id, "group_id", 0::bigint AS position FROM "course" WHERE "group_id" IS NOT NULL
  UNION ALL
  SELECT "course_id", "group_id", row_number() OVER (PARTITION BY "course_id" ORDER BY "added_at", "id")
  FROM "cohort_course" WHERE "group_id" IS NOT NULL
), enrollment AS (
  SELECT DISTINCT ON (rd."id") rd."id" AS row_id, gm."id" AS groupmember_id
  FROM "live_session_reminder_delivery" rd
  JOIN "lesson" l ON l."id" = rd."lesson_id"
  JOIN course_group cg ON cg.course_id = l."course_id"
  JOIN "groupmember" gm ON gm."group_id" = cg."group_id" AND gm."profile_id" = rd."profile_id"
  WHERE rd."group_member_id" IS NULL
  ORDER BY rd."id", cg.position > 0, gm."role_id" <> 3, cg.position
)
UPDATE "live_session_reminder_delivery" rd SET "group_member_id" = e.groupmember_id
FROM enrollment e WHERE rd."id" = e.row_id;--> statement-breakpoint
--> Unique keys move to the enrollment
ALTER TABLE "lesson_completion" DROP CONSTRAINT IF EXISTS "unique_lesson_profile";--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_completion_lesson_member_unique" ON "lesson_completion" ("lesson_id","group_member_id") WHERE "group_member_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_completion_lesson_profile_no_member_unique" ON "lesson_completion" ("lesson_id","profile_id") WHERE "group_member_id" is null;--> statement-breakpoint
ALTER TABLE "lesson_video_progress" DROP CONSTRAINT IF EXISTS "lesson_video_progress_lesson_profile_asset_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_progress_lesson_member_asset_unique" ON "lesson_video_progress" ("lesson_id","group_member_id","asset_id") WHERE "group_member_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_progress_lesson_profile_asset_no_member_unique" ON "lesson_video_progress" ("lesson_id","profile_id","asset_id") WHERE "group_member_id" is null;--> statement-breakpoint
DROP INDEX IF EXISTS "live_session_reminder_delivery_lesson_profile_offset_unique";--> statement-breakpoint
CREATE UNIQUE INDEX "live_session_reminder_delivery_lesson_member_offset_unique" ON "live_session_reminder_delivery" ("lesson_id","group_member_id","offset_minutes") WHERE "group_member_id" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "live_session_reminder_lesson_profile_offset_no_member_unique" ON "live_session_reminder_delivery" ("lesson_id","profile_id","offset_minutes") WHERE "group_member_id" is null;--> statement-breakpoint
ALTER TABLE "course_completion_record" DROP CONSTRAINT IF EXISTS "course_completion_record_course_profile_cycle_key";--> statement-breakpoint
ALTER TABLE "course_completion_record" ADD CONSTRAINT "course_completion_record_group_member_cycle_key" UNIQUE ("group_member_id","cycle_number");
