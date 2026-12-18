ALTER TABLE "learning_path_certificate_issue" DROP COLUMN "title";--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" DROP COLUMN "issuer";--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD COLUMN "verify_code" varchar(8);--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD COLUMN "expires_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD COLUMN "revoked_by" uuid;--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD COLUMN "revoke_reason" text;--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD COLUMN "metadata" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue" ADD CONSTRAINT "learning_path_certificate_issue_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "learning_path_certificate_issue_verify_code_key" ON "learning_path_certificate_issue" USING btree ("verify_code");--> statement-breakpoint
DO $$
DECLARE
  r RECORD;
  alphabet text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  code text;
  attempt int;
  random_byte int;
BEGIN
  FOR r IN SELECT id FROM "learning_path_certificate_issue" WHERE "verify_code" IS NULL LOOP
    attempt := 0;
    LOOP
      code := '';
      FOR i IN 1..8 LOOP
        LOOP
          random_byte := get_byte(uuid_send(gen_random_uuid()), 0);
          EXIT WHEN random_byte < 248;
        END LOOP;
        code := code || substr(alphabet, (random_byte % 31) + 1, 1);
      END LOOP;
      IF EXISTS (SELECT 1 FROM "course_certificate_issue" WHERE "verify_code" = code) THEN
        attempt := attempt + 1;
        IF attempt > 20 THEN
          RAISE EXCEPTION 'Failed to generate unique verify_code after 20 attempts for id %', r.id;
        END IF;
        CONTINUE;
      END IF;
      BEGIN
        UPDATE "learning_path_certificate_issue" SET "verify_code" = code WHERE id = r.id;
        EXIT;
      EXCEPTION WHEN unique_violation THEN
        attempt := attempt + 1;
        IF attempt > 20 THEN
          RAISE EXCEPTION 'Failed to generate unique verify_code after 20 attempts for id %', r.id;
        END IF;
      END;
    END LOOP;
  END LOOP;
END $$;--> statement-breakpoint
CREATE TABLE "learning_path_certificate_issue_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"certificate_issue_id" uuid NOT NULL,
	"action" varchar(20) NOT NULL,
	"actor_id" uuid,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue_event" ADD CONSTRAINT "learning_path_certificate_issue_event_issue_id_fkey" FOREIGN KEY ("certificate_issue_id") REFERENCES "public"."learning_path_certificate_issue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_path_certificate_issue_event" ADD CONSTRAINT "learning_path_certificate_issue_event_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_learning_path_certificate_issue_event_issue_id" ON "learning_path_certificate_issue_event" USING btree ("certificate_issue_id");
