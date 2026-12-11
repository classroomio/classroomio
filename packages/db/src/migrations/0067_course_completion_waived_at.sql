ALTER TABLE "course_completion_record" ADD COLUMN IF NOT EXISTS "waived_at" timestamp with time zone;--> statement-breakpoint
UPDATE "course_completion_record" SET "waived_at" = "updated_at" WHERE "status" = 'waived' AND "waived_at" IS NULL;
