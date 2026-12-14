// Intentionally empty by default.
// Add Drizzle tables here when the site actually needs a database.
// See examples/d1/db/schema.ts for an opt-in example.
import { sqliteTable, text, integer, uniqueIndex } from 'drizzle-orm/sqlite-core';
export const workspace = sqliteTable('workspace', {
  id: text('id').primaryKey(),
  payload: text('payload').notNull(),
  revision: integer('revision').notNull().default(0),
});
export const employeePhotos = sqliteTable('employee_photos', {
  key: text('key').primaryKey(),
  name: text('name').notNull(),
  objectKey: text('object_key').notNull(),
  contentType: text('content_type').notNull(),
  updatedAt: text('updated_at').notNull(),
});
export const planReleases = sqliteTable(
  'plan_releases',
  {
    id: text('id').primaryKey(),
    kind: text('kind').notNull(),
    week: text('week').notNull(),
    version: integer('version').notNull(),
    createdAt: text('created_at').notNull(),
    actor: text('actor').notNull(),
    sourceRevision: integer('source_revision').notNull(),
    objectKey: text('object_key').notNull(),
    recipient: text('recipient').notNull().default(''),
    recipientName: text('recipient_name').notNull().default(''),
    emailStatus: text('email_status').notNull().default('not_requested'),
    emailId: text('email_id'),
    emailError: text('email_error'),
    emailAt: text('email_at'),
    requestId: text('request_id').notNull().unique(),
  },
  t => [uniqueIndex('release_week_version').on(t.kind, t.week, t.version)],
);
export const communicationSettings = sqliteTable('communication_settings', {
  id: text('id').primaryKey(),
  recipient: text('recipient').notNull().default(''),
  recipientName: text('recipient_name').notNull().default(''),
});
