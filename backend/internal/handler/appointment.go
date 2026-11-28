package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type AppointmentHandler struct{}

func NewAppointmentHandler() *AppointmentHandler {
	return &AppointmentHandler{}
}

type AppointmentListItem struct {
	ID                 string  `json:"id"`
	DoctorID           string  `json:"doctor_id"`
	DoctorName         string  `json:"doctor_name"`
	PatientID          string  `json:"patient_id"`
	PatientName        string  `json:"patient_name"`
	PatientPhone       string  `json:"patient_phone"`
	PatientEmail       string  `json:"patient_email,omitempty"`
	ServiceID          *string `json:"service_id,omitempty"`
	ServiceName        *string `json:"service_name,omitempty"`
	StartsAt           string  `json:"starts_at"`
	EndsAt             string  `json:"ends_at"`
	Status             string  `json:"status"`
	ApprovalStatus     string  `json:"approval_status"`
	CancellationReason *string `json:"cancellation_reason,omitempty"`
	Notes              *string `json:"notes,omitempty"`
	CreatedAt          string  `json:"created_at"`
}

func (h *AppointmentHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	doctorID := r.URL.Query().Get("doctor_id")
	patientID := r.URL.Query().Get("patient_id")
	status := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("status")))
	date := r.URL.Query().Get("date") // YYYY-MM-DD

	limit := 100
	if l := r.URL.Query().Get("limit"); l != "" {
		if n, err := strconv.Atoi(l); err == nil && n > 0 {
			if n > 200 {
				n = 200
			}
			limit = n
		}
	}
	offset := 0
	if o := r.URL.Query().Get("offset"); o != "" {
		if n, err := strconv.Atoi(o); err == nil && n >= 0 {
			offset = n
		}
	}

	var conditions []string
	var args []any

	conditions = append(conditions, "a.deleted_at IS NULL")

	if doctorID != "" {
		conditions = append(conditions, "a.doctor_id = ?")
		args = append(args, doctorID)
	}
	if patientID != "" {
		conditions = append(conditions, "UPPER(a.patient_id) = UPPER(?)")
		args = append(args, patientID)
	}
	if status != "" {
		switch status {
		case "pending":
			conditions = append(conditions, "COALESCE(a.approval_status, 'approved') = 'pending' AND a.status != 'cancelled'")
		case "booked":
			conditions = append(conditions, "a.status = 'booked' AND COALESCE(a.approval_status, 'approved') != 'pending'")
		default:
			conditions = append(conditions, "a.status = ?")
			args = append(args, status)
		}
	}
	if date != "" {
		conditions = append(conditions, "date(a.starts_at) = ?")
		args = append(args, date)
	}

	whereClause := strings.Join(conditions, " AND ")

	query := fmt.Sprintf(`
		SELECT a.id, a.doctor_id, COALESCE(u.name, 'Doctor') as doctor_name, a.patient_id,
		       p.name as patient_name, p.phone as patient_phone, COALESCE(p.email, '') as patient_email,
		       a.service_id, s.name as service_name, a.starts_at, a.ends_at,
		       a.status, COALESCE(a.approval_status, 'approved') as approval_status,
		       a.cancellation_reason, a.notes, a.created_at
		FROM appointments a
		LEFT JOIN users u ON a.doctor_id = u.id
		JOIN patients p ON a.patient_id = p.id
		LEFT JOIN services s ON a.service_id = s.id
		WHERE %s
		ORDER BY CASE WHEN COALESCE(a.approval_status, 'approved') = 'pending' AND a.status != 'cancelled' THEN 0 ELSE 1 END, a.starts_at ASC
		LIMIT ? OFFSET ?
	`, whereClause)

	args = append(args, limit, offset)

	rows, err := tdb.DB().QueryContext(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query appointments")
		return
	}
	defer rows.Close()

	list := make([]AppointmentListItem, 0)
	for rows.Next() {
		var a AppointmentListItem
		if err := rows.Scan(
			&a.ID, &a.DoctorID, &a.DoctorName, &a.PatientID,
			&a.PatientName, &a.PatientPhone, &a.PatientEmail,
			&a.ServiceID, &a.ServiceName, &a.StartsAt, &a.EndsAt,
			&a.Status, &a.ApprovalStatus,
			&a.CancellationReason, &a.Notes, &a.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan appointment")
			return
		}
		if a.ApprovalStatus == "pending" && a.Status == "booked" {
			a.Status = "pending"
		}
		list = append(list, a)
	}

	response.JSON(w, http.StatusOK, list)
}

type CreateAppointmentRequest struct {
	DoctorID  string  `json:"doctor_id"`
	PatientID string  `json:"patient_id"`
	ServiceID *string `json:"service_id,omitempty"`
	StartsAt  string  `json:"starts_at"` // ISO8601 or 2006-01-02 15:04:05
	EndsAt    string  `json:"ends_at"`
	Notes     *string `json:"notes,omitempty"`
}

func (h *AppointmentHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreateAppointmentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.PatientID = strings.TrimSpace(req.PatientID)
	if req.PatientID == "" || req.StartsAt == "" || req.EndsAt == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "patient_id, starts_at, and ends_at are required")
		return
	}

	// Resolve patient case-insensitively by Patient ID
	var canonicalPatientID string
	err := tdb.DB().QueryRowContext(r.Context(), `SELECT id FROM patients WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL`, req.PatientID).Scan(&canonicalPatientID)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "No registered patient found with ID "+req.PatientID)
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to look up patient")
		return
	}
	req.PatientID = canonicalPatientID

	// Safe Doctor ID Resolution
	var doctorExists int
	_ = tdb.DB().QueryRowContext(r.Context(), "SELECT COUNT(1) FROM users WHERE id = ?", req.DoctorID).Scan(&doctorExists)
	if doctorExists == 0 {
		var firstDoctorID string
		_ = tdb.DB().QueryRowContext(r.Context(), "SELECT id FROM users WHERE role = 'doctor' LIMIT 1").Scan(&firstDoctorID)
		if firstDoctorID != "" {
			req.DoctorID = firstDoctorID
		} else {
			_ = tdb.DB().QueryRowContext(r.Context(), "SELECT id FROM users LIMIT 1").Scan(&req.DoctorID)
		}
	}

	// Safe Service ID Resolution
	var serviceID *string
	if req.ServiceID != nil && *req.ServiceID != "" {
		var svcExists int
		_ = tdb.DB().QueryRowContext(r.Context(), "SELECT COUNT(1) FROM services WHERE id = ?", *req.ServiceID).Scan(&svcExists)
		if svcExists > 0 {
			serviceID = req.ServiceID
		}
	}

	startTime, err := parseTime(req.StartsAt)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_TIME", "Invalid starts_at format")
		return
	}
	endTime, err := parseTime(req.EndsAt)
	if err != nil || !endTime.After(startTime) {
		response.Error(w, http.StatusBadRequest, "INVALID_TIME", "ends_at must be strictly after starts_at")
		return
	}

	startStr := startTime.Format("2006-01-02 15:04:05")
	endStr := endTime.Format("2006-01-02 15:04:05")
	id := genRandomID("apt")

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var overlapCount int
		collisionQuery := `
			SELECT COUNT(1) FROM appointments
			WHERE doctor_id = ?
			  AND status NOT IN ('cancelled')
			  AND deleted_at IS NULL
			  AND starts_at < ? AND ends_at > ?
		`
		err := tx.QueryRowContext(r.Context(), collisionQuery, req.DoctorID, endStr, startStr).Scan(&overlapCount)
		if err != nil {
			return err
		}
		if overlapCount > 0 {
			return errors.New("DOUBLE_BOOKING_CONFLICT")
		}

		insertQuery := `
			INSERT INTO appointments (id, doctor_id, patient_id, service_id, starts_at, ends_at, status, approval_status, notes)
			VALUES (?, ?, ?, ?, ?, ?, 'booked', 'approved', ?)
		`
		_, err = tx.ExecContext(r.Context(), insertQuery, id, req.DoctorID, req.PatientID, serviceID, startStr, endStr, req.Notes)
		if err != nil {
			return err
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "CREATE", "appointment", id, "Booked appointment for patient "+req.PatientID))
	})

	if err != nil {
		if err.Error() == "DOUBLE_BOOKING_CONFLICT" {
			response.Error(w, http.StatusConflict, "DOUBLE_BOOKED", "Doctor is already booked for this time window")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"id":              id,
		"patient_id":      req.PatientID,
		"starts_at":       startStr,
		"ends_at":         endStr,
		"status":          "booked",
		"approval_status": "approved",
	})
}

func (h *AppointmentHandler) Approve(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tenantObj, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	aptID := chi.URLParam(r, "id")

	var patientID, patientName, patientPhone, patientEmail, portalPassPlain, startsAt, doctorName string
	clinicName := "Clinic Care"
	if tenantObj != nil {
		clinicName = tenantObj.Name
	}
	var customClinicName, brevoAPIKey, brevoSenderEmail string
	_ = tdb.DB().QueryRowContext(r.Context(), `
		SELECT COALESCE(clinic_name, ''), COALESCE(brevo_api_key, ''), COALESCE(brevo_sender_email, '')
		FROM clinic_settings WHERE id = 1
	`).Scan(&customClinicName, &brevoAPIKey, &brevoSenderEmail)
	if strings.TrimSpace(customClinicName) != "" {
		clinicName = strings.TrimSpace(customClinicName)
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `
			SELECT a.patient_id, p.name, p.phone, COALESCE(p.email, ''), COALESCE(p.portal_password_plain, ''),
			       a.starts_at, COALESCE(u.name, 'Doctor')
			FROM appointments a
			JOIN patients p ON a.patient_id = p.id
			LEFT JOIN users u ON a.doctor_id = u.id
			WHERE a.id = ? AND a.deleted_at IS NULL
		`
		err := tx.QueryRowContext(r.Context(), query, aptID).Scan(
			&patientID, &patientName, &patientPhone, &patientEmail, &portalPassPlain, &startsAt, &doctorName,
		)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("NOT_FOUND")
		}
		if err != nil {
			return err
		}

		if strings.TrimSpace(portalPassPlain) == "" {
			portalPassPlain = generateNameMatchedPassword(patientName, patientID)
			passHash, err := auth.HashPassword(portalPassPlain)
			if err != nil {
				return err
			}
			_, err = tx.ExecContext(r.Context(), `
				UPDATE patients SET password_hash = ?, portal_password_plain = ?, updated_at = CURRENT_TIMESTAMP
				WHERE id = ?
			`, passHash, portalPassPlain, patientID)
			if err != nil {
				return err
			}
		}

		_, err = tx.ExecContext(r.Context(), `
			UPDATE appointments SET status = 'booked', approval_status = 'approved', updated_at = CURRENT_TIMESTAMP
			WHERE id = ?
		`, aptID)
		if err != nil {
			return err
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "APPROVE", "appointment", aptID, "Approved appointment for patient "+patientID))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Appointment not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	portalURL := strings.TrimRight(r.Header.Get("Origin"), "/")
	if portalURL != "" {
		portalURL += "/portal/login"
	}

	emailData := approvalEmailData{
		ToEmail:          patientEmail,
		ClinicName:       clinicName,
		DoctorName:       doctorName,
		PatientID:        patientID,
		PatientName:      patientName,
		StartsAt:         startsAt,
		PortalURL:        portalURL,
		PortalPassword:   portalPassPlain,
		BrevoAPIKey:      brevoAPIKey,
		BrevoSenderEmail: brevoSenderEmail,
	}

	emailSent, emailNote := sendAndLogApprovalEmail(r.Context(), tdb, emailData, "appointment_approval", aptID)
	subject, body := buildApprovalMessage(emailData)

	response.JSON(w, http.StatusOK, map[string]any{
		"success":         true,
		"appointment_id":  aptID,
		"status":          "booked",
		"approval_status": "approved",
		"patient_id":      patientID,
		"patient_name":    patientName,
		"patient_phone":   patientPhone,
		"patient_email":   patientEmail,
		"portal_password": portalPassPlain,
		"email_sent":      emailSent,
		"email_note":      emailNote,
		"mailto_url":      buildMailtoURL(patientEmail, subject, body),
		"whatsapp_url":    buildWhatsAppNotificationURL(patientPhone, body),
		"message_text":    body,
	})
}

type UpdateAppointmentRequest struct {
	Status             *string `json:"status"` // pending, booked, confirmed, checked_in, in_consult, completed, cancelled, no_show
	CancellationReason *string `json:"cancellation_reason"`
	StartsAt           *string `json:"starts_at"`
	EndsAt             *string `json:"ends_at"`
	Notes              *string `json:"notes"`
}

func (h *AppointmentHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	aptID := chi.URLParam(r, "id")

	var req UpdateAppointmentRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var doctorID, currentStarts, currentEnds string
		err := tx.QueryRowContext(r.Context(), `SELECT doctor_id, starts_at, ends_at FROM appointments WHERE id = ? AND deleted_at IS NULL`, aptID).Scan(&doctorID, &currentStarts, &currentEnds)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("NOT_FOUND")
		}
		if err != nil {
			return err
		}

		// Rescheduling check
		if req.StartsAt != nil && req.EndsAt != nil {
			startTime, err := parseTime(*req.StartsAt)
			if err != nil {
				return errors.New("INVALID_START_TIME")
			}
			endTime, err := parseTime(*req.EndsAt)
			if err != nil || !endTime.After(startTime) {
				return errors.New("INVALID_END_TIME")
			}

			startStr := startTime.Format("2006-01-02 15:04:05")
			endStr := endTime.Format("2006-01-02 15:04:05")

			var overlapCount int
			collisionQuery := `
				SELECT COUNT(1) FROM appointments
				WHERE doctor_id = ?
				  AND id != ?
				  AND status NOT IN ('cancelled')
				  AND deleted_at IS NULL
				  AND starts_at < ? AND ends_at > ?
			`
			if err := tx.QueryRowContext(r.Context(), collisionQuery, doctorID, aptID, endStr, startStr).Scan(&overlapCount); err != nil {
				return err
			}
			if overlapCount > 0 {
				return errors.New("DOUBLE_BOOKING_CONFLICT")
			}

			_, err = tx.ExecContext(r.Context(), `UPDATE appointments SET starts_at = ?, ends_at = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, startStr, endStr, aptID)
			if err != nil {
				return err
			}
		}

		if req.Status != nil {
			st := strings.ToLower(strings.TrimSpace(*req.Status))
			if st == "confirmed" {
				st = "booked"
			}
			validStatuses := map[string]bool{
				"booked": true, "checked_in": true, "in_consult": true, "completed": true, "cancelled": true, "no_show": true,
			}
			if !validStatuses[st] {
				return errors.New("INVALID_STATUS")
			}

			approvalUpdate := ""
			if st == "booked" || st == "checked_in" || st == "in_consult" || st == "completed" {
				approvalUpdate = ", approval_status = 'approved'"
			} else if st == "cancelled" {
				approvalUpdate = ", approval_status = 'rejected'"
			}

			query := fmt.Sprintf(`UPDATE appointments SET status = ?%s, cancellation_reason = COALESCE(?, cancellation_reason), updated_at = CURRENT_TIMESTAMP WHERE id = ?`, approvalUpdate)
			_, err = tx.ExecContext(r.Context(), query, st, req.CancellationReason, aptID)
			if err != nil {
				return err
			}
		}

		if req.Notes != nil {
			_, _ = tx.ExecContext(r.Context(), `UPDATE appointments SET notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, *req.Notes, aptID)
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "UPDATE", "appointment", aptID, "Updated appointment status/details"))
	})

	if err != nil {
		switch err.Error() {
		case "NOT_FOUND":
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Appointment not found")
		case "DOUBLE_BOOKING_CONFLICT":
			response.Error(w, http.StatusConflict, "DOUBLE_BOOKED", "Doctor is already booked for this rescheduled window")
		case "INVALID_STATUS":
			response.Error(w, http.StatusBadRequest, "INVALID_STATUS", "Invalid appointment status")
		default:
			response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		}
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

type Slot struct {
	StartTime   string `json:"start_time"` // "2006-01-02 09:00:00"
	EndTime     string `json:"end_time"`   // "2006-01-02 09:15:00"
	IsAvailable bool   `json:"is_available"`
}

func (h *AppointmentHandler) GetSlots(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	doctorID := r.URL.Query().Get("doctor_id")
	dateStr := r.URL.Query().Get("date") // "YYYY-MM-DD"

	if doctorID == "" || dateStr == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_PARAMS", "doctor_id and date are required")
		return
	}

	targetDate, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_DATE", "date must be YYYY-MM-DD")
		return
	}

	var onLeave int
	leaveQuery := `SELECT COUNT(1) FROM doctor_leaves WHERE doctor_id = ? AND ? BETWEEN start_date AND end_date`
	_ = tdb.DB().QueryRowContext(r.Context(), leaveQuery, doctorID, dateStr).Scan(&onLeave)
	if onLeave > 0 {
		response.JSON(w, http.StatusOK, []Slot{})
		return
	}

	dayOfWeek := int(targetDate.Weekday())
	var startTimeStr, endTimeStr string
	var slotDuration int
	schedQuery := `SELECT start_time, end_time, slot_duration_minutes FROM doctor_schedules WHERE doctor_id = ? AND day_of_week = ? AND is_active = 1`
	err = tdb.DB().QueryRowContext(r.Context(), schedQuery, doctorID, dayOfWeek).Scan(&startTimeStr, &endTimeStr, &slotDuration)
	if errors.Is(err, sql.ErrNoRows) {
		response.JSON(w, http.StatusOK, []Slot{})
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query doctor schedule")
		return
	}

	if slotDuration <= 0 {
		slotDuration = 15
	}

	aptQuery := `SELECT starts_at, ends_at FROM appointments WHERE doctor_id = ? AND date(starts_at) = ? AND status NOT IN ('cancelled') AND deleted_at IS NULL`
	rows, err := tdb.DB().QueryContext(r.Context(), aptQuery, doctorID, dateStr)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query appointments")
		return
	}
	defer rows.Close()

	type bookedRange struct {
		start time.Time
		end   time.Time
	}
	booked := make([]bookedRange, 0)
	for rows.Next() {
		var sStr, eStr string
		if err := rows.Scan(&sStr, &eStr); err == nil {
			s, err1 := parseTime(sStr)
			e, err2 := parseTime(eStr)
			if err1 == nil && err2 == nil {
				booked = append(booked, bookedRange{start: s, end: e})
			}
		}
	}

	schedStart, _ := time.Parse("15:04", startTimeStr)
	schedEnd, _ := time.Parse("15:04", endTimeStr)

	curr := time.Date(targetDate.Year(), targetDate.Month(), targetDate.Day(), schedStart.Hour(), schedStart.Minute(), 0, 0, time.UTC)
	limitEnd := time.Date(targetDate.Year(), targetDate.Month(), targetDate.Day(), schedEnd.Hour(), schedEnd.Minute(), 0, 0, time.UTC)

	slots := make([]Slot, 0)
	for curr.Before(limitEnd) {
		slotEnd := curr.Add(time.Duration(slotDuration) * time.Minute)
		if slotEnd.After(limitEnd) {
			break
		}

		available := true
		for _, b := range booked {
			if curr.Before(b.end) && slotEnd.After(b.start) {
				available = false
				break
			}
		}

		slots = append(slots, Slot{
			StartTime:   curr.Format("2006-01-02 15:04:05"),
			EndTime:     slotEnd.Format("2006-01-02 15:04:05"),
			IsAvailable: available,
		})

		curr = slotEnd
	}

	response.JSON(w, http.StatusOK, slots)
}

func parseTime(s string) (time.Time, error) {
	s = strings.TrimSpace(s)
	formats := []string{
		time.RFC3339,
		"2006-01-02 15:04:05",
		"2006-01-02T15:04:05",
		"2006-01-02 15:04",
		"2006-01-02T15:04",
	}
	for _, f := range formats {
		if t, err := time.Parse(f, s); err == nil {
			return t.UTC(), nil
		}
	}
	return time.Time{}, errors.New("unsupported time format")
}
