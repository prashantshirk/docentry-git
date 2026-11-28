-- Migration 007: Branding, portal visibility controls, email logs, and internal doctor-staff chat

ALTER TABLE clinic_settings ADD COLUMN logo_url TEXT NOT NULL DEFAULT '';
ALTER TABLE clinic_settings ADD COLUMN brand_color TEXT NOT NULL DEFAULT '#ff4f00';
ALTER TABLE clinic_settings ADD COLUMN tagline TEXT NOT NULL DEFAULT '';
ALTER TABLE clinic_settings ADD COLUMN portal_features_json TEXT NOT NULL DEFAULT '{}';

CREATE TABLE IF NOT EXISTS email_logs (
	id TEXT PRIMARY KEY,
	recipient_email TEXT NOT NULL,
	recipient_name TEXT NOT NULL DEFAULT '',
	subject TEXT NOT NULL,
	email_type TEXT NOT NULL DEFAULT 'general',
	status TEXT NOT NULL DEFAULT 'sent',
	provider TEXT NOT NULL DEFAULT '',
	error_message TEXT NOT NULL DEFAULT '',
	patient_id TEXT NOT NULL DEFAULT '',
	appointment_id TEXT NOT NULL DEFAULT '',
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_email_logs_created ON email_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS internal_messages (
	id TEXT PRIMARY KEY,
	channel_type TEXT NOT NULL DEFAULT 'staff',
	sender_id TEXT NOT NULL,
	sender_name TEXT NOT NULL,
	sender_role TEXT NOT NULL,
	recipient_id TEXT NOT NULL DEFAULT '',
	recipient_name TEXT NOT NULL DEFAULT '',
	message TEXT NOT NULL,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_internal_messages_channel ON internal_messages(channel_type, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_internal_messages_participants ON internal_messages(sender_id, recipient_id, created_at ASC);

