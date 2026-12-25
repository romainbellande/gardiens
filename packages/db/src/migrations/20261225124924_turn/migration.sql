CREATE TABLE "turn" (
	"adventure_id" text,
	"number" integer,
	"event" text NOT NULL,
	"choice" text NOT NULL,
	"next_event" text NOT NULL,
	"roll" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "turn_pkey" PRIMARY KEY("adventure_id","number")
);
--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_adventure_id_adventure_id_fkey" FOREIGN KEY ("adventure_id") REFERENCES "adventure"("id") ON DELETE CASCADE;