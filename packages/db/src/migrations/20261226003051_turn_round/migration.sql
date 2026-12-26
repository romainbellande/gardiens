ALTER TABLE "turn" ADD COLUMN "round" jsonb;--> statement-breakpoint
ALTER TABLE "turn" ALTER COLUMN "choice" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "turn" ADD CONSTRAINT "turn_choice_or_round" CHECK (num_nonnulls("choice", "round") = 1);