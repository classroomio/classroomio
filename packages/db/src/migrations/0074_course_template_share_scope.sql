CREATE TYPE "public"."TEMPLATE_SHARE_SCOPE" AS ENUM('ORGANIZATION', 'ACCOUNT');--> statement-breakpoint
ALTER TABLE "course" ADD COLUMN "template_share_scope" "public"."TEMPLATE_SHARE_SCOPE" DEFAULT 'ORGANIZATION' NOT NULL;--> statement-breakpoint
ALTER TABLE "course" ADD CONSTRAINT "course_template_share_scope_requires_template" CHECK ("course"."template_share_scope" = 'ORGANIZATION' OR "course"."is_template");--> statement-breakpoint
CREATE INDEX "course_template_share_scope_idx" ON "course" ("template_share_scope") WHERE "template_share_scope" <> 'ORGANIZATION';--> statement-breakpoint
ALTER TABLE "organizationmember_email_notifications" ADD COLUMN "template_shared" boolean DEFAULT true NOT NULL;
