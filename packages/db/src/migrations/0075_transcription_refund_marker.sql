CREATE TABLE IF NOT EXISTS "transcription_minute_refund" (
	"provider_order_id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
