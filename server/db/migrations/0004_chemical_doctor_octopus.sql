ALTER TABLE "attendance_claim_items" DROP CONSTRAINT "attendance_claim_items_subject_id_subjects_id_fk";
--> statement-breakpoint
ALTER TABLE "attendance_claims" DROP CONSTRAINT "attendance_claims_certificate_id_certificates_id_fk";
--> statement-breakpoint
ALTER TABLE "calendar_events" ADD COLUMN "end_date" date;--> statement-breakpoint
ALTER TABLE "attendance_claim_items" ADD CONSTRAINT "attendance_claim_items_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claims" ADD CONSTRAINT "attendance_claims_certificate_id_certificates_id_fk" FOREIGN KEY ("certificate_id") REFERENCES "public"."certificates"("id") ON DELETE restrict ON UPDATE no action;