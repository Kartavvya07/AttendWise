CREATE TABLE "attendance_baselines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"baseline_method" varchar(30) NOT NULL,
	"effective_date" date NOT NULL,
	"attended_units" integer,
	"conducted_units" integer,
	"reported_percentage" numeric(5, 2),
	"source_type" varchar(30) DEFAULT 'manual_entry' NOT NULL,
	"confidence_level" varchar(20) DEFAULT 'verified' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "class_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"session_date" date NOT NULL,
	"period_number" integer DEFAULT 1 NOT NULL,
	"start_time" varchar(10),
	"end_time" varchar(10),
	"status" varchar(20) DEFAULT 'conducted' NOT NULL,
	"outcome" varchar(20) DEFAULT 'unknown' NOT NULL,
	"units" integer DEFAULT 1 NOT NULL,
	"source_type" varchar(30) DEFAULT 'manual' NOT NULL,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_user_subject_date_period" UNIQUE("user_id","subject_id","session_date","period_number")
);
--> statement-breakpoint
CREATE TABLE "session_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"class_session_id" uuid,
	"subject_id" uuid,
	"user_id" uuid NOT NULL,
	"action" varchar(50) NOT NULL,
	"previous_status" varchar(20),
	"new_status" varchar(20),
	"previous_outcome" varchar(20),
	"new_outcome" varchar(20),
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "subjects" (
	"50" varchar,
	"100" varchar,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"semester_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"name" varchar(100) NOT NULL,
	"code" varchar(50),
	"type" varchar(20) DEFAULT 'Theory' NOT NULL,
	"required_threshold" numeric(5, 2) DEFAULT '75.00' NOT NULL,
	"personal_target" numeric(5, 2),
	"unit_weight" integer DEFAULT 1 NOT NULL,
	"is_archived" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "attendance_baselines" ADD CONSTRAINT "attendance_baselines_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendance_baselines" ADD CONSTRAINT "attendance_baselines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "class_sessions" ADD CONSTRAINT "class_sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_audit_logs" ADD CONSTRAINT "session_audit_logs_class_session_id_class_sessions_id_fk" FOREIGN KEY ("class_session_id") REFERENCES "public"."class_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_audit_logs" ADD CONSTRAINT "session_audit_logs_subject_id_subjects_id_fk" FOREIGN KEY ("subject_id") REFERENCES "public"."subjects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session_audit_logs" ADD CONSTRAINT "session_audit_logs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_semester_id_semesters_id_fk" FOREIGN KEY ("semester_id") REFERENCES "public"."semesters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subjects" ADD CONSTRAINT "subjects_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_baselines_subject_id" ON "attendance_baselines" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "idx_baselines_user_id" ON "attendance_baselines" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_baselines_subject_effective" ON "attendance_baselines" USING btree ("subject_id","effective_date");--> statement-breakpoint
CREATE INDEX "idx_sessions_subject_date" ON "class_sessions" USING btree ("subject_id","session_date");--> statement-breakpoint
CREATE INDEX "idx_sessions_user_date" ON "class_sessions" USING btree ("user_id","session_date");--> statement-breakpoint
CREATE INDEX "idx_audit_session_id" ON "session_audit_logs" USING btree ("class_session_id");--> statement-breakpoint
CREATE INDEX "idx_audit_user_id" ON "session_audit_logs" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_audit_subject_id" ON "session_audit_logs" USING btree ("subject_id");--> statement-breakpoint
CREATE INDEX "idx_subjects_user_id" ON "subjects" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "idx_subjects_semester_id" ON "subjects" USING btree ("semester_id");--> statement-breakpoint
CREATE INDEX "idx_subjects_user_semester" ON "subjects" USING btree ("user_id","semester_id","is_archived");