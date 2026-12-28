ALTER TABLE "semesters" ADD COLUMN "next_checkpoint" date;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "expected_classes" integer;--> statement-breakpoint
ALTER TABLE "subjects" ADD COLUMN "checkpoint_estimate" jsonb;