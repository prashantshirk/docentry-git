-- Migration 003: Clinical Schema (Patients, Doctors, Services, Appointments, Queue, Consultations, Prescriptions, Files)

-- 1. PATIENTS
CREATE TABLE IF NOT EXISTS patients (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT,
    date_of_birth DATE,
    gender TEXT CHECK(gender IN ('male', 'female', 'other', 'unspecified')),
    blood_group TEXT CHECK(blood_group IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-', 'unknown')),
    allergies TEXT,
    chronic_conditions TEXT,
    emergency_contact_name TEXT,
    emergency_contact_phone TEXT,
    emergency_contact_relation TEXT,
    tags TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_patients_phone ON patients(phone) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_patients_name ON patients(name) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_patients_created ON patients(created_at DESC);

-- FTS5 Full-Text Search
CREATE VIRTUAL TABLE IF NOT EXISTS patients_fts USING fts5(
    patient_id UNINDEXED,
    name,
    phone,
    email,
    emergency_contact_name,
    tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS trg_patients_fts_insert AFTER INSERT ON patients BEGIN
    INSERT INTO patients_fts (patient_id, name, phone, email, emergency_contact_name)
    VALUES (new.id, new.name, new.phone, COALESCE(new.email, ''), COALESCE(new.emergency_contact_name, ''));
END;

CREATE TRIGGER IF NOT EXISTS trg_patients_fts_update AFTER UPDATE ON patients BEGIN
    DELETE FROM patients_fts WHERE patient_id = old.id;
    INSERT INTO patients_fts (patient_id, name, phone, email, emergency_contact_name)
    VALUES (new.id, new.name, new.phone, COALESCE(new.email, ''), COALESCE(new.emergency_contact_name, ''));
END;

CREATE TRIGGER IF NOT EXISTS trg_patients_fts_delete AFTER DELETE ON patients BEGIN
    DELETE FROM patients_fts WHERE patient_id = old.id;
END;

-- 2. DOCTOR AVAILABILITY & LEAVES
CREATE TABLE IF NOT EXISTS doctor_profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    specialization TEXT NOT NULL,
    license_number TEXT,
    bio TEXT,
    consultation_fee_cents INTEGER NOT NULL DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS doctor_schedules (
    id TEXT PRIMARY KEY,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL CHECK(day_of_week BETWEEN 0 AND 6),
    start_time TEXT NOT NULL,
    end_time TEXT NOT NULL,
    slot_duration_minutes INTEGER NOT NULL DEFAULT 15,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_doctor_schedules_lookup ON doctor_schedules(doctor_id, day_of_week) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS doctor_leaves (
    id TEXT PRIMARY KEY,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_doctor_leaves_range ON doctor_leaves(doctor_id, start_date, end_date);

-- 3. SERVICES
CREATE TABLE IF NOT EXISTS services (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    duration_minutes INTEGER NOT NULL DEFAULT 15,
    price_cents INTEGER NOT NULL DEFAULT 0,
    description TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_services_active ON services(name) WHERE is_active = 1 AND deleted_at IS NULL;

-- 4. APPOINTMENTS
CREATE TABLE IF NOT EXISTS appointments (
    id TEXT PRIMARY KEY,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    service_id TEXT REFERENCES services(id) ON DELETE SET NULL,
    starts_at DATETIME NOT NULL,
    ends_at DATETIME NOT NULL,
    status TEXT NOT NULL DEFAULT 'booked' CHECK(status IN ('booked', 'checked_in', 'in_consult', 'completed', 'cancelled', 'no_show')),
    cancellation_reason TEXT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_appointments_collision ON appointments(doctor_id, starts_at, ends_at) 
    WHERE status NOT IN ('cancelled') AND deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_appointments_patient ON appointments(patient_id, starts_at DESC);
CREATE INDEX IF NOT EXISTS idx_appointments_status ON appointments(status, starts_at);

-- 5. WALK-IN QUEUE
CREATE TABLE IF NOT EXISTS queue_tokens (
    id TEXT PRIMARY KEY,
    queue_date DATE NOT NULL,
    token_number INTEGER NOT NULL,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    doctor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'waiting' CHECK(status IN ('waiting', 'in_consult', 'completed', 'cancelled')),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(queue_date, token_number)
);

CREATE INDEX IF NOT EXISTS idx_queue_active ON queue_tokens(queue_date, status, token_number);

-- 6. CONSULTATIONS (SOAP & Vitals)
CREATE TABLE IF NOT EXISTS consultations (
    id TEXT PRIMARY KEY,
    appointment_id TEXT REFERENCES appointments(id) ON DELETE SET NULL,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    vitals_json TEXT,
    chief_complaint TEXT NOT NULL,
    soap_subjective TEXT,
    soap_objective TEXT,
    soap_assessment TEXT,
    soap_plan TEXT,
    diagnosis TEXT,
    follow_up_date DATE,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_consultations_patient ON consultations(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_consultations_doctor ON consultations(doctor_id, created_at DESC);

-- 7. PRESCRIPTIONS & MEDICINE LIBRARY
CREATE TABLE IF NOT EXISTS medicine_library (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    generic_name TEXT,
    form TEXT NOT NULL,
    strength TEXT NOT NULL,
    default_instructions TEXT,
    is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_medicine_name ON medicine_library(name) WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS prescription_templates (
    id TEXT PRIMARY KEY,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    items_json TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS prescriptions (
    id TEXT PRIMARY KEY,
    consultation_id TEXT REFERENCES consultations(id) ON DELETE CASCADE,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
    doctor_id TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    instructions TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS prescription_items (
    id TEXT PRIMARY KEY,
    prescription_id TEXT NOT NULL REFERENCES prescriptions(id) ON DELETE CASCADE,
    medicine_name TEXT NOT NULL,
    dosage TEXT NOT NULL,
    frequency TEXT NOT NULL,
    duration TEXT NOT NULL,
    instructions TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_prescriptions_patient ON prescriptions(patient_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_prescription_items_rx ON prescription_items(prescription_id);

-- 8. PATIENT FILE ATTACHMENTS
CREATE TABLE IF NOT EXISTS patient_files (
    id TEXT PRIMARY KEY,
    patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
    consultation_id TEXT REFERENCES consultations(id) ON DELETE SET NULL,
    file_name TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    file_size_bytes INTEGER NOT NULL CHECK(file_size_bytes <= 5242880),
    mime_type TEXT NOT NULL,
    uploaded_by TEXT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    notes TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
);

CREATE INDEX IF NOT EXISTS idx_patient_files_patient ON patient_files(patient_id) WHERE deleted_at IS NULL;

