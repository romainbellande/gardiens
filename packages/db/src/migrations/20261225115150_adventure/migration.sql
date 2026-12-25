CREATE TYPE "adventure_status" AS ENUM('generating', 'generation_failed', 'in_progress', 'completed');--> statement-breakpoint
CREATE TABLE "adventure" (
	"id" text PRIMARY KEY,
	"player_id" text NOT NULL,
	"lore" text NOT NULL,
	"character_id" text NOT NULL,
	"status" "adventure_status" DEFAULT 'generating'::"adventure_status" NOT NULL,
	"current_event" text,
	"creation_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "adventure_player_creation_key" UNIQUE("player_id","creation_key")
);
--> statement-breakpoint
CREATE TABLE "chapter" (
	"adventure_id" text,
	"number" integer,
	"document" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chapter_pkey" PRIMARY KEY("adventure_id","number")
);
--> statement-breakpoint
CREATE INDEX "adventure_player_idx" ON "adventure" ("player_id","created_at");--> statement-breakpoint
ALTER TABLE "adventure" ADD CONSTRAINT "adventure_player_id_user_id_fkey" FOREIGN KEY ("player_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "adventure" ADD CONSTRAINT "adventure_character_id_character_id_fkey" FOREIGN KEY ("character_id") REFERENCES "character"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "chapter" ADD CONSTRAINT "chapter_adventure_id_adventure_id_fkey" FOREIGN KEY ("adventure_id") REFERENCES "adventure"("id") ON DELETE CASCADE;