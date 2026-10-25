import {
  pgTable,
  uuid,
  varchar,
  text,
  timestamp,
  date,
  integer,
  boolean,
  numeric,
  unique,
  index,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  displayName: varchar('display_name', { length: 100 }).notNull(),
  email: varchar('email', { length: 255 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const sessions = pgTable(
  'sessions',
  {
    // SHA-256 hash (64 hex characters) of the high-entropy random session token
    id: varchar('id', { length: 64 }).primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_sessions_user_id').on(table.userId),
    index('idx_sessions_expires_at').on(table.expiresAt),
  ]
);

export const semesters = pgTable(
  'semesters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    institutionName: varchar('institution_name', { length: 200 }),
    academicYear: varchar('academic_year', { length: 50 }).notNull(), // e.g., "2026-2027"
    name: varchar('name', { length: 100 }).notNull(), // e.g., "Semester 4"
    startDate: date('start_date').notNull(),
    endDate: date('end_date').notNull(),
    status: varchar('status', { length: 20 }).default('active').notNull(), // 'active', 'upcoming', 'archived'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_semesters_user_status').on(table.userId, table.status),
  ]
);

export const subjects = pgTable(
  'subjects',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 100 }).notNull(),
    code: varchar('code', { length: 50 }), // e.g., "CS101"
    type: varchar('type', { length: 20 }).default('Theory').notNull(), // 'Theory', 'Lab', 'Seminar', 'Tutorial'
    requiredThreshold: numeric('required_threshold', { precision: 5, scale: 2 }).default('75.00').notNull(),
    personalTarget: numeric('personal_target', { precision: 5, scale: 2 }), // optional safety target >= requiredThreshold
    unitWeight: integer('unit_weight').default(1).notNull(), // 1 for standard 1-period class, 2 for 2-period lab
    instructor: varchar('100'),
    room: varchar('50'),
    isArchived: boolean('is_archived').default(false).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_subjects_user_id').on(table.userId),
    index('idx_subjects_semester_id').on(table.semesterId),
    index('idx_subjects_user_semester').on(table.userId, table.semesterId, table.isArchived),
  ]
);

export const attendanceBaselines = pgTable(
  'attendance_baselines',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    baselineMethod: varchar('baseline_method', { length: 30 }).notNull(), // 'exact_counts', 'percentage_only', 'historical_reconstruction', 'start_from_today'
    effectiveDate: date('effective_date').notNull(), // Horizon date through which this baseline is valid
    attendedUnits: integer('attended_units'), // Nullable for percentage_only
    conductedUnits: integer('conducted_units'), // Nullable for percentage_only
    reportedPercentage: numeric('reported_percentage', { precision: 5, scale: 2 }),
    sourceType: varchar('source_type', { length: 30 }).default('manual_entry').notNull(), // 'manual_entry', 'portal_import', 'estimate'
    confidenceLevel: varchar('confidence_level', { length: 20 }).default('verified').notNull(), // 'verified', 'estimated', 'unverified'
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_baselines_subject_id').on(table.subjectId),
    index('idx_baselines_user_id').on(table.userId),
    index('idx_baselines_subject_effective').on(table.subjectId, table.effectiveDate),
  ]
);

export const classSessions = pgTable(
  'class_sessions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    sessionDate: date('session_date').notNull(),
    periodNumber: integer('period_number').default(1).notNull(), // Period slot (allows 2+ sessions for same subject on same date)
    startTime: varchar('start_time', { length: 10 }), // e.g. "08:55"
    endTime: varchar('end_time', { length: 10 }), // e.g. "09:50"
    status: varchar('status', { length: 20 }).default('conducted').notNull(), // 'scheduled', 'conducted', 'cancelled'
    outcome: varchar('outcome', { length: 20 }).default('unknown').notNull(), // 'attended', 'absent', 'cancelled', 'unknown'
    units: integer('units').default(1).notNull(),
    sourceType: varchar('source_type', { length: 30 }).default('manual').notNull(), // 'manual', 'timetable_generation', 'imported'
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique('uq_user_subject_date_period').on(
      table.userId,
      table.subjectId,
      table.sessionDate,
      table.periodNumber
    ),
    index('idx_sessions_subject_date').on(table.subjectId, table.sessionDate),
    index('idx_sessions_user_date').on(table.userId, table.sessionDate),
  ]
);

export const sessionAuditLogs = pgTable(
  'session_audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    classSessionId: uuid('class_session_id').references(() => classSessions.id, {
      onDelete: 'set null',
    }),
    subjectId: uuid('subject_id').references(() => subjects.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    action: varchar('action', { length: 50 }).notNull(), // 'outcome_change', 'status_change', 'correction', 'baseline_created'
    previousStatus: varchar('previous_status', { length: 20 }),
    newStatus: varchar('new_status', { length: 20 }),
    previousOutcome: varchar('previous_outcome', { length: 20 }),
    newOutcome: varchar('new_outcome', { length: 20 }),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_audit_session_id').on(table.classSessionId),
    index('idx_audit_user_id').on(table.userId),
    index('idx_audit_subject_id').on(table.subjectId),
  ]
);

export const timetableEntries = pgTable(
  'timetable_entries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    semesterId: uuid('semester_id')
      .notNull()
      .references(() => semesters.id, { onDelete: 'cascade' }),
    subjectId: uuid('subject_id')
      .notNull()
      .references(() => subjects.id, { onDelete: 'cascade' }),
    dayOfWeek: integer('day_of_week').notNull(), // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    startTime: varchar('start_time', { length: 5 }).notNull(), // "HH:mm" e.g. "08:55"
    endTime: varchar('end_time', { length: 5 }).notNull(), // "HH:mm" e.g. "09:50"
    room: varchar('room', { length: 50 }),
    sessionType: varchar('session_type', { length: 20 }).default('Theory').notNull(),
    periodNumber: integer('period_number').default(1).notNull(),
    notes: text('notes'),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('idx_timetable_user_semester').on(table.userId, table.semesterId),
    index('idx_timetable_semester_day').on(table.semesterId, table.dayOfWeek),
    index('idx_timetable_subject_id').on(table.subjectId),
  ]
);

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  semesters: many(semesters),
  subjects: many(subjects),
  classSessions: many(classSessions),
  attendanceBaselines: many(attendanceBaselines),
  sessionAuditLogs: many(sessionAuditLogs),
  timetableEntries: many(timetableEntries),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
}));

export const semestersRelations = relations(semesters, ({ one, many }) => ({
  user: one(users, {
    fields: [semesters.userId],
    references: [users.id],
  }),
  subjects: many(subjects),
  timetableEntries: many(timetableEntries),
}));

export const subjectsRelations = relations(subjects, ({ one, many }) => ({
  semester: one(semesters, {
    fields: [subjects.semesterId],
    references: [semesters.id],
  }),
  user: one(users, {
    fields: [subjects.userId],
    references: [users.id],
  }),
  classSessions: many(classSessions),
  baselines: many(attendanceBaselines),
  auditLogs: many(sessionAuditLogs),
  timetableEntries: many(timetableEntries),
}));

export const timetableEntriesRelations = relations(timetableEntries, ({ one }) => ({
  user: one(users, {
    fields: [timetableEntries.userId],
    references: [users.id],
  }),
  semester: one(semesters, {
    fields: [timetableEntries.semesterId],
    references: [semesters.id],
  }),
  subject: one(subjects, {
    fields: [timetableEntries.subjectId],
    references: [subjects.id],
  }),
}));

export const attendanceBaselinesRelations = relations(attendanceBaselines, ({ one }) => ({
  subject: one(subjects, {
    fields: [attendanceBaselines.subjectId],
    references: [subjects.id],
  }),
  user: one(users, {
    fields: [attendanceBaselines.userId],
    references: [users.id],
  }),
}));

export const classSessionsRelations = relations(classSessions, ({ one, many }) => ({
  subject: one(subjects, {
    fields: [classSessions.subjectId],
    references: [subjects.id],
  }),
  user: one(users, {
    fields: [classSessions.userId],
    references: [users.id],
  }),
  auditLogs: many(sessionAuditLogs),
}));

export const sessionAuditLogsRelations = relations(sessionAuditLogs, ({ one }) => ({
  classSession: one(classSessions, {
    fields: [sessionAuditLogs.classSessionId],
    references: [classSessions.id],
  }),
  subject: one(subjects, {
    fields: [sessionAuditLogs.subjectId],
    references: [subjects.id],
  }),
  user: one(users, {
    fields: [sessionAuditLogs.userId],
    references: [users.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type NewSession = typeof sessions.$inferInsert;
export type Semester = typeof semesters.$inferSelect;
export type NewSemester = typeof semesters.$inferInsert;
export type Subject = typeof subjects.$inferSelect;
export type NewSubject = typeof subjects.$inferInsert;
export type AttendanceBaseline = typeof attendanceBaselines.$inferSelect;
export type NewAttendanceBaseline = typeof attendanceBaselines.$inferInsert;
export type ClassSession = typeof classSessions.$inferSelect;
export type NewClassSession = typeof classSessions.$inferInsert;
export type SessionAuditLog = typeof sessionAuditLogs.$inferSelect;
export type NewSessionAuditLog = typeof sessionAuditLogs.$inferInsert;
export type TimetableEntry = typeof timetableEntries.$inferSelect;
export type NewTimetableEntry = typeof timetableEntries.$inferInsert;
