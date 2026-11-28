package handler

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type DoctorHandler struct{}

func NewDoctorHandler() *DoctorHandler {
	return &DoctorHandler{}
}

type DoctorListItem struct {
	ID                     string  `json:"id"`
	Name                   string  `json:"name"`
	Email                  string  `json:"email"`
	Specialization         *string `json:"specialization,omitempty"`
	LicenseNumber          *string `json:"license_number,omitempty"`
	Bio                    *string `json:"bio,omitempty"`
	ConsultationFeeCents   int     `json:"consultation_fee_cents"`
}

func (h *DoctorHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	query := `
		SELECT u.id, u.name, u.email, dp.specialization, dp.license_number, dp.bio, COALESCE(dp.consultation_fee_cents, 0)
		FROM users u
		LEFT JOIN doctor_profiles dp ON u.id = dp.user_id
		WHERE u.role IN ('doctor', 'owner')
		ORDER BY CASE WHEN u.role = 'doctor' THEN 0 ELSE 1 END, u.name ASC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query doctors")
		return
	}
	defer rows.Close()

	doctors := make([]DoctorListItem, 0)
	for rows.Next() {
		var d DoctorListItem
		if err := rows.Scan(&d.ID, &d.Name, &d.Email, &d.Specialization, &d.LicenseNumber, &d.Bio, &d.ConsultationFeeCents); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to parse doctors")
			return
		}
		doctors = append(doctors, d)
	}

	response.JSON(w, http.StatusOK, doctors)
}

type ScheduleDay struct {
	DayOfWeek           int    `json:"day_of_week"` // 0-6
	StartTime           string `json:"start_time"`  // "09:00"
	EndTime             string `json:"end_time"`    // "17:00"
	SlotDurationMinutes int    `json:"slot_duration_minutes"`
	IsActive            bool   `json:"is_active"`
}

func (h *DoctorHandler) GetSchedule(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	doctorID := chi.URLParam(r, "id")

	query := `
		SELECT day_of_week, start_time, end_time, slot_duration_minutes, is_active
		FROM doctor_schedules
		WHERE doctor_id = ?
		ORDER BY day_of_week ASC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, doctorID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query schedule")
		return
	}
	defer rows.Close()

	schedules := make([]ScheduleDay, 0)
	for rows.Next() {
		var s ScheduleDay
		var isActiveInt int
		if err := rows.Scan(&s.DayOfWeek, &s.StartTime, &s.EndTime, &s.SlotDurationMinutes, &isActiveInt); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan schedule")
			return
		}
		s.IsActive = isActiveInt == 1
		schedules = append(schedules, s)
	}

	response.JSON(w, http.StatusOK, schedules)
}

func (h *DoctorHandler) SetSchedule(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	doctorID := chi.URLParam(r, "id")

	var days []ScheduleDay
	if err := json.NewDecoder(r.Body).Decode(&days); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON array")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// Clear existing schedule and re-insert
		_, err := tx.ExecContext(r.Context(), `DELETE FROM doctor_schedules WHERE doctor_id = ?`, doctorID)
		if err != nil {
			return err
		}

		stmt, err := tx.PrepareContext(r.Context(), `
			INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
			VALUES (?, ?, ?, ?, ?, ?, ?)
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, d := range days {
			activeInt := 0
			if d.IsActive {
				activeInt = 1
			}
			if d.SlotDurationMinutes <= 0 {
				d.SlotDurationMinutes = 15
			}
			schedID := genRandomID("sch")
			if _, err := stmt.ExecContext(r.Context(), schedID, doctorID, d.DayOfWeek, d.StartTime, d.EndTime, d.SlotDurationMinutes, activeInt); err != nil {
				return err
			}
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "UPDATE", "doctor_schedule", doctorID, "Updated weekly schedule"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to update schedule")
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

type LeaveItem struct {
	ID        string `json:"id"`
	StartDate string `json:"start_date"`
	EndDate   string `json:"end_date"`
	Reason    string `json:"reason"`
}

func (h *DoctorHandler) GetLeaves(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	doctorID := chi.URLParam(r, "id")

	query := `SELECT id, start_date, end_date, COALESCE(reason, '') FROM doctor_leaves WHERE doctor_id = ? ORDER BY start_date DESC`
	rows, err := tdb.DB().QueryContext(r.Context(), query, doctorID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query leaves")
		return
	}
	defer rows.Close()

	leaves := make([]LeaveItem, 0)
	for rows.Next() {
		var l LeaveItem
		if err := rows.Scan(&l.ID, &l.StartDate, &l.EndDate, &l.Reason); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan leave")
			return
		}
		leaves = append(leaves, l)
	}

	response.JSON(w, http.StatusOK, leaves)
}

func (h *DoctorHandler) AddLeave(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	doctorID := chi.URLParam(r, "id")

	var req LeaveItem
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	if req.StartDate == "" || req.EndDate == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_DATES", "start_date and end_date are required")
		return
	}

	leaveID := genRandomID("lea")
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `INSERT INTO doctor_leaves (id, doctor_id, start_date, end_date, reason) VALUES (?, ?, ?, ?, ?)`
		_, err := tx.ExecContext(r.Context(), query, leaveID, doctorID, req.StartDate, req.EndDate, req.Reason)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "doctor_leave", leaveID, "Added doctor leave: "+req.StartDate+" to "+req.EndDate))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to add leave")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{"id": leaveID, "success": true})
}

func (h *DoctorHandler) DeleteLeave(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	leaveID := chi.URLParam(r, "leave_id")

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		_, err := tx.ExecContext(r.Context(), `DELETE FROM doctor_leaves WHERE id = ?`, leaveID)
		if err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "DELETE", "doctor_leave", leaveID, "Removed doctor leave"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to delete leave")
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

type CreateDoctorRequest struct {
	Name                 string `json:"name"`
	Email                string `json:"email"`
	Password             string `json:"password"`
	Specialization       string `json:"specialization"`
	LicenseNumber        string `json:"license_number"`
	ConsultationFeeCents int    `json:"consultation_fee_cents"`
}

func (h *DoctorHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreateDoctorRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}
	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if req.Name == "" || req.Email == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "Doctor name and email are required")
		return
	}
	if strings.TrimSpace(req.Password) == "" {
		req.Password = genRandomID("doc")
	}
	if req.ConsultationFeeCents <= 0 {
		req.ConsultationFeeCents = 50000
	}

	hash, err := auth.HashPassword(req.Password)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash password")
		return
	}

	docID := genRandomID("usr")
	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(r.Context(), `
			INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'doctor')
		`, docID, req.Name, req.Email, hash); err != nil {
			return err
		}
		if _, err := tx.ExecContext(r.Context(), `
			INSERT INTO doctor_profiles (user_id, specialization, license_number, consultation_fee_cents)
			VALUES (?, ?, ?, ?)
		`, docID, strings.TrimSpace(req.Specialization), strings.TrimSpace(req.LicenseNumber), req.ConsultationFeeCents); err != nil {
			return err
		}
		// Seed default Mon-Sat 09:00-17:00 schedule for the new doctor
		for dow := 1; dow <= 6; dow++ {
			_, _ = tx.ExecContext(r.Context(), `
				INSERT INTO doctor_schedules (id, doctor_id, day_of_week, start_time, end_time, slot_duration_minutes, is_active)
				VALUES (?, ?, ?, '09:00', '17:00', 20, 1)
			`, genRandomID("sch"), docID, dow)
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "doctor", docID, "Added doctor "+req.Name))
	})
	if err != nil {
		response.Error(w, http.StatusConflict, "DOCTOR_CREATE_FAILED", "Could not create doctor (email may already exist): "+err.Error())
		return
	}

	response.JSON(w, http.StatusCreated, DoctorListItem{
		ID:                   docID,
		Name:                 req.Name,
		Email:                req.Email,
		Specialization:       &req.Specialization,
		LicenseNumber:        &req.LicenseNumber,
		ConsultationFeeCents: req.ConsultationFeeCents,
	})
}

func (h *DoctorHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	docID := chi.URLParam(r, "id")

	if claims != nil && claims.UserID == docID {
		response.Error(w, http.StatusBadRequest, "CANNOT_DELETE_SELF", "Cannot delete your own account")
		return
	}

	var role string
	if err := tdb.DB().QueryRowContext(r.Context(), `SELECT role FROM users WHERE id = ?`, docID).Scan(&role); err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Doctor not found")
		return
	}
	if role == "owner" {
		response.Error(w, http.StatusBadRequest, "CANNOT_DELETE_OWNER", "Cannot delete the clinic owner")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		_, _ = tx.ExecContext(r.Context(), `DELETE FROM doctor_schedules WHERE doctor_id = ?`, docID)
		_, _ = tx.ExecContext(r.Context(), `DELETE FROM doctor_leaves WHERE doctor_id = ?`, docID)
		_, _ = tx.ExecContext(r.Context(), `DELETE FROM doctor_profiles WHERE user_id = ?`, docID)
		_, err := tx.ExecContext(r.Context(), `DELETE FROM users WHERE id = ?`, docID)
		if err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "DELETE", "doctor", docID, "Removed doctor"))
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to remove doctor: "+err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

