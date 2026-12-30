CREATE TABLE "lesson_video_use" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_org_id" uuid,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"is_trial" boolean DEFAULT false NOT NULL,
	"asked_at" timestamp with time zone,
	"failed_at" timestamp with time zone,
	"lesson_id" uuid NOT NULL,
	"language" varchar(16) NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"made_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "lesson_video_use" ADD CONSTRAINT "lesson_video_use_account_org_id_fkey" FOREIGN KEY ("account_org_id") REFERENCES "public"."organization"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_lesson_video_use_account" ON "lesson_video_use" USING btree ("account_org_id","started_at");--> statement-breakpoint
CREATE INDEX "idx_lesson_video_use_organization" ON "lesson_video_use" USING btree ("organization_id","started_at");--> statement-breakpoint
CREATE INDEX "idx_lesson_video_use_user" ON "lesson_video_use" USING btree ("user_id");
