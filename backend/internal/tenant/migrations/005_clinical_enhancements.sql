-- Migration 005: Extended Patient Demographics, Portal Passwords, Appointment Approvals, and Clinic Settings

ALTER TABLE patients ADD COLUMN age INTEGER NOT NULL DEFAULT 0;
ALTER TABLE patients ADD COLUMN occupation TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN address TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN password_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE patients ADD COLUMN portal_password_plain TEXT NOT NULL DEFAULT '';

ALTER TABLE appointments ADD COLUMN approval_status TEXT NOT NULL DEFAULT 'approved';

CREATE TABLE IF NOT EXISTS clinic_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    clinic_name TEXT NOT NULL DEFAULT '',
    doctor_name TEXT NOT NULL DEFAULT '',
    qualification TEXT NOT NULL DEFAULT 'MBBS, MD',
    registration_no TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    consultation_fee_cents INTEGER NOT NULL DEFAULT 50000,
    followup_fee_cents INTEGER NOT NULL DEFAULT 30000,
    slot_duration_mins INTEGER NOT NULL DEFAULT 20,
    rx_header_note TEXT NOT NULL DEFAULT '',
    rx_footer_note TEXT NOT NULL DEFAULT 'Please bring this prescription on your next visit.',
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO clinic_settings (id) VALUES (1);

