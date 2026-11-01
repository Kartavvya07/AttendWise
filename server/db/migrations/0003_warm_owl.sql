CREATE TABLE "attendance_claim_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_id" uuid NOT NULL,
	"subject_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"period_number" integer DEFAULT 1 NOT NULL,
	"timetable_entry_id" uuid,
	"units" integer DEFAULT 1 NOT NULL,
	"status" varchar(30) DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendance_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"certificate_id" uuid NOT NULL,
	"semester_id" uuid NOT NULL,
	"status" varchar(40) DEFAULT 'pending' NOT NULL,
	"claim_notes" text,
	"reviewed_by" varchar(100),
	"reviewed_at" timestamp with time zone,
	"rejection_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"semester_id" uuid NOT NULL,
	"event_date" date NOT NULL,
	"name" varchar(100) NOT NULL,
	"event_type" varchar(30) DEFAULT 'holiday' NOT NULL,
	"timetable_entry_id" uuid,
	"subject_id" uuid,
	"period_number" integer,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "certificates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"event_name" varchar(200) NOT NULL,
	"organizer" varchar(200),
	"recipient_name" varchar(100),
	"issue_date" date,
	"start_date" date,
	"end_date" date,
	"start_time" varchar(10),
	"end_time" varchar(10),
	"credential_id" varchar(100),
	"document_path" varchar(500),
	"document_original_name" varchar(255),
	"document_mime_type" varchar(100),
	"document_size_bytes" integer,
	"coverage_type" varchar(30) DEFAULT 'unspecified' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "claim_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"claim_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"previous_status" varchar(40),
	"new_status" varchar(40) NOT NULL,
	"changed_by_role" varchar(30) DEFAULT 'student' NOT NULL,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance_claim_items" ADD CONSTRAINT "attendance_claim_items_claim_id_attendance_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."attendance_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claim_items" ADD CONSTRAINT "attendance_claim_items_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claim_items" ADD CONSTRAINT "attendance_claim_items_timetable_entry_id_timetable_entries_id_fk" FOREIGN KEY ("timetable_entry_id") REFERENCES "public"."timetable_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claims" ADD CONSTRAINT "attendance_claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claims" ADD CONSTRAINT "attendance_claims_certificate_id_certificates_id_fk" FOREIGN KEY ("certificate_id") REFERENCES "public"."certificates"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_claims" ADD CONSTRAINT "attendance_claims_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_timetable_entry_id_timetable_entries_id_fk" FOREIGN KEY ("timetable_entry_id") REFERENCES "public"."timetable_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_events" ADD CONSTRAINT "calendar_events_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "certificates" ADD CONSTRAINT "certificates_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_audit_logs" ADD CONSTRAINT "claim_audit_logs_claim_id_attendance_claims_id_fk" FOREIGN KEY ("claim_id") REFERENCES "public"."attendance_claims"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claim_audit_logs" ADD CONSTRAINT "claim_audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_claim_items_claim_id" ON "attendance_claim_items" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "idx_claim_items_subject_date" ON "attendance_claim_items" USING btree ("subject_id","session_date");--> statement-breakpoint
CREATE INDEX "idx_claims_user_semester" ON "attendance_claims" USING btree ("user_id","semester_id");--> statement-breakpoint
CREATE INDEX "idx_claims_certificate_id" ON "attendance_claims" USING btree ("certificate_id");--> statement-breakpoint
CREATE INDEX "idx_claims_status" ON "attendance_claims" USING btree ("status");--> statement-breakpoint
CREATE INDEX "idx_calendar_user_semester" ON "calendar_events" USING btree ("user_id","semester_id");--> statement-breakpoint
CREATE INDEX "idx_calendar_semester_date" ON "calendar_events" USING btree ("semester_id","event_date");--> statement-breakpoint
CREATE INDEX "idx_certificates_user_id" ON "certificates" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_claim_audit_claim_id" ON "claim_audit_logs" USING btree ("claim_id");--> statement-breakpoint
CREATE INDEX "idx_claim_audit_user_id" ON "claim_audit_logs" USING btree ("user_id");