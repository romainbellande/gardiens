CREATE TABLE "character" (
	"id" text PRIMARY KEY,
	"player_id" text NOT NULL,
	"lore" text NOT NULL,
	"race" text NOT NULL,
	"class" text NOT NULL,
	"background" text NOT NULL,
	"name" text NOT NULL,
	"backstory" text NOT NULL,
	"sheet" jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "character_player_lore_idx" ON "character" ("player_id","lore");--> statement-breakpoint
ALTER TABLE "character" ADD CONSTRAINT "character_player_id_user_id_fkey" FOREIGN KEY ("player_id") REFERENCES "user"("id") ON DELETE CASCADE;