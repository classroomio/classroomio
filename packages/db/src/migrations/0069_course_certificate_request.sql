CREATE TABLE IF NOT EXISTS "course_certificate_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"course_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"reason" varchar(20) NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL,
	"notified_at" timestamp with time zone,
	CONSTRAINT "course_certificate_request_course_profile_key" UNIQUE("course_id","profile_id")
);
--> statement-breakpoint
ALTER TABLE "course_certificate_request" ADD CONSTRAINT "course_certificate_request_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "course_certificate_request" ADD CONSTRAINT "course_certificate_request_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;
