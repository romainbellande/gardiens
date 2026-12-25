ALTER TABLE "character" ADD COLUMN "creation_key" text DEFAULT gen_random_uuid()::text NOT NULL;--> statement-breakpoint
-- The default was only for the Characters that already exist.
ALTER TABLE "character" ALTER COLUMN "creation_key" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "character" ADD CONSTRAINT "character_player_creation_key" UNIQUE("player_id","creation_key");