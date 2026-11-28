package handler_test

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/handler"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

func TestDoubleBookingLogicTableDriven(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-appointment-test-*")
	if err != nil {
		t.Fatalf("temp dir error: %v", err)
	}
	defer os.RemoveAll(tempDir)

	jwtSecret := "test-appointment-jwt-secret-key-12345"
	ctx := context.Background()

	// 1. Setup Control DB & Tenant Cache
	ctrlDB, err := control.Open(filepath.Join(tempDir, "control.db"))
	if err != nil {
		t.Fatalf("open control db: %v", err)
	}
	defer ctrlDB.Close()

	cache := tenant.NewCache(5, func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	})
	defer cache.CloseAll()

	clinic, err := ctrlDB.CreateTenant(ctx, "c_booking", "booking-clinic", "Booking Clinic", "key_book_123", "*", "pro")
	if err != nil {
		t.Fatalf("create tenant: %v", err)
	}

	tdb, err := cache.Get(ctx, clinic.Slug)
	if err != nil {
		t.Fatalf("get tenant db: %v", err)
	}

	// 2. Seed Doctors, Patient, and Existing Baseline Appointments
	doc1ID := "doc_1"
	doc2ID := "doc_2"
	patientID := "pat_1"

	err = tdb.WriteTx(ctx, func(tx *sql.Tx) error {
		// Seed doctors
		_, err = tx.Exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Dr. One', 'doc1@clinic.com', 'h', 'doctor')`, doc1ID)
		if err != nil {
			return err
		}
		_, err = tx.Exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES (?, 'Dr. Two', 'doc2@clinic.com', 'h', 'doctor')`, doc2ID)
		if err != nil {
			return err
		}
		// Seed patient
		_, err = tx.Exec(`INSERT INTO patients (id, name, phone) VALUES (?, 'Patient One', '1234567890')`, patientID)
		if err != nil {
			return err
		}

		// Existing Active Baseline Appointment for doc_1: 10:00 to 10:30 on 2026-11-15
		_, err = tx.Exec(`
			INSERT INTO appointments (id, doctor_id, patient_id, starts_at, ends_at, status)
			VALUES ('apt_base_1', ?, ?, '2026-11-15 10:00:00', '2026-11-15 10:30:00', 'booked')
		`, doc1ID, patientID)
		if err != nil {
			return err
		}

		// Existing Cancelled Appointment for doc_1: 11:00 to 11:30 on 2026-11-15
		_, err = tx.Exec(`
			INSERT INTO appointments (id, doctor_id, patient_id, starts_at, ends_at, status)
			VALUES ('apt_cancelled_1', ?, ?, '2026-11-15 11:00:00', '2026-11-15 11:30:00', 'cancelled')
		`, doc1ID, patientID)
		return err
	})
	if err != nil {
		t.Fatalf("seed error: %v", err)
	}

	// 3. Router setup
	aptHandler := handler.NewAppointmentHandler()
	r := chi.NewRouter()
	r.Group(func(cr chi.Router) {
		cr.Use(middleware.RequireTenant(ctrlDB, cache))
		cr.Use(middleware.RequireAuth(jwtSecret))
		cr.Post("/api/clinic/appointments", aptHandler.Create)
	})

	token, _ := auth.GenerateAccessToken(jwtSecret, "usr_admin", clinic.ID, "owner", "owner@clinic.com")

	// 4. Table-Driven Test Matrix for Double-Booking
	tests := []struct {
		name          string
		doctorID      string
		startsAt      string
		endsAt        string
		shouldConflict bool // true -> 409 Conflict; false -> 201 Created
	}{
		{
			name:          "exact overlap with active appointment",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 10:00:00",
			endsAt:        "2026-11-15 10:30:00",
			shouldConflict: true,
		},
		{
			name:          "starts earlier and overlaps into active appointment",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 09:45:00",
			endsAt:        "2026-11-15 10:15:00",
			shouldConflict: true,
		},
		{
			name:          "starts inside and ends after active appointment",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 10:15:00",
			endsAt:        "2026-11-15 10:45:00",
			shouldConflict: true,
		},
		{
			name:          "completely encloses active appointment",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 09:30:00",
			endsAt:        "2026-11-15 11:00:00",
			shouldConflict: true,
		},
		{
			name:          "completely inside active appointment",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 10:05:00",
			endsAt:        "2026-11-15 10:25:00",
			shouldConflict: true,
		},
		{
			name:          "adjacent before: ends exactly when active starts -> ALLOWED",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 09:30:00",
			endsAt:        "2026-11-15 10:00:00",
			shouldConflict: false,
		},
		{
			name:          "adjacent after: starts exactly when active ends -> ALLOWED",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 10:30:00",
			endsAt:        "2026-11-15 11:00:00",
			shouldConflict: false,
		},
		{
			name:          "overlaps with CANCELLED appointment -> ALLOWED",
			doctorID:      doc1ID,
			startsAt:      "2026-11-15 11:00:00",
			endsAt:        "2026-11-15 11:30:00",
			shouldConflict: false,
		},
		{
			name:          "same time window but for DIFFERENT doctor -> ALLOWED",
			doctorID:      doc2ID, // Different doctor!
			startsAt:      "2026-11-15 10:00:00",
			endsAt:        "2026-11-15 10:30:00",
			shouldConflict: false,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			payload := map[string]any{
				"doctor_id":  tt.doctorID,
				"patient_id": patientID,
				"starts_at":  tt.startsAt,
				"ends_at":    tt.endsAt,
			}
			bodyBytes, _ := json.Marshal(payload)
			req := httptest.NewRequest("POST", "/api/clinic/appointments", bytes.NewReader(bodyBytes))
			req.Header.Set("X-Clinic-Id", clinic.ID)
			req.Header.Set("X-Clinic-Key", "key_book_123")
			req.Header.Set("Authorization", "Bearer "+token)
			req.Header.Set("Content-Type", "application/json")

			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)

			if tt.shouldConflict {
				if rec.Code != http.StatusConflict {
					t.Errorf("expected 409 Conflict, got status %d, body: %s", rec.Code, rec.Body.String())
				}
			} else {
				if rec.Code != http.StatusCreated {
					t.Errorf("expected 201 Created, got status %d, body: %s", rec.Code, rec.Body.String())
				}
			}
		})
	}
}

