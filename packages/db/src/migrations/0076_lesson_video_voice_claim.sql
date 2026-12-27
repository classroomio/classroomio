CREATE TABLE IF NOT EXISTS "lesson_video_voice_claim" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "lesson_video_ref_id" uuid NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "lesson_video_voice_claim" DROP CONSTRAINT IF EXISTS "lesson_video_voice_claim_lesson_video_ref_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_voice_claim" ADD CONSTRAINT "lesson_video_voice_claim_lesson_video_ref_id_fkey" FOREIGN KEY ("lesson_video_ref_id") REFERENCES "lesson_video_ref"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lesson_video_voice_claim_ref" ON "lesson_video_voice_claim" ("lesson_video_ref_id");
