ALTER TABLE "lesson_video_ref" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ALTER COLUMN "lesson_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD COLUMN "owner_id" uuid GENERATED ALWAYS AS (COALESCE(lesson_id, asset_id)) STORED NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD COLUMN "copied_from_video_id" text;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD COLUMN "copied_from_version" text;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD CONSTRAINT "lesson_video_ref_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_video_ref" ADD CONSTRAINT "lesson_video_ref_owner_check" CHECK (("lesson_video_ref"."asset_id" IS NULL AND "lesson_video_ref"."lesson_id" IS NOT NULL AND "lesson_video_ref"."course_id" IS NOT NULL) OR ("lesson_video_ref"."asset_id" IS NOT NULL AND "lesson_video_ref"."lesson_id" IS NULL AND "lesson_video_ref"."course_id" IS NULL));--> statement-breakpoint
CREATE UNIQUE INDEX "lesson_video_ref_copy_unique" ON "lesson_video_ref" USING btree ("organization_id","copied_from_video_id","copied_from_version");--> statement-breakpoint
CREATE INDEX "idx_lesson_video_ref_owner" ON "lesson_video_ref" USING btree ("owner_id","status");--> statement-breakpoint
ALTER TABLE "lesson_video_charge" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_change_claim" DROP CONSTRAINT IF EXISTS "lesson_video_change_claim_lesson_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD CONSTRAINT "lesson_video_follow_up_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD COLUMN "asset_id" uuid;--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE TABLE "library_video_text" (
	"asset_id" uuid PRIMARY KEY NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "library_video_text" ADD CONSTRAINT "library_video_text_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "public"."assets"("id") ON DELETE cascade ON UPDATE no action;
