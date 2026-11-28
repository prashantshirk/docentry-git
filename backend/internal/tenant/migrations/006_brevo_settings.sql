-- Migration 006: Brevo Transactional Email Configuration per clinic

ALTER TABLE clinic_settings ADD COLUMN brevo_api_key TEXT NOT NULL DEFAULT '';
ALTER TABLE clinic_settings ADD COLUMN brevo_sender_email TEXT NOT NULL DEFAULT '';

