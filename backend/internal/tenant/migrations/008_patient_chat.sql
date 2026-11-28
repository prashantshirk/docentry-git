-- Migration 008: Role-isolated Patient <-> Doctor and Patient <-> Staff chat

CREATE TABLE IF NOT EXISTS patient_messages (
	id TEXT PRIMARY KEY,
	patient_id TEXT NOT NULL,
	patient_name TEXT NOT NULL DEFAULT '',
	channel_type TEXT NOT NULL DEFAULT 'doctor', -- 'doctor' or 'staff'
	doctor_id TEXT NOT NULL DEFAULT '',
	sender_type TEXT NOT NULL, -- 'patient', 'doctor', 'staff'
	sender_id TEXT NOT NULL,
	sender_name TEXT NOT NULL,
	message TEXT NOT NULL,
	created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_patient_messages_lookup ON patient_messages(patient_id, channel_type, created_at ASC);

