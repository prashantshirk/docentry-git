package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

type PublicBookingHandler struct {
	controlDB *control.DB
	cache     *tenant.Cache
}

func NewPublicBookingHandler(controlDB *control.DB, cache *tenant.Cache) *PublicBookingHandler {
	return &PublicBookingHandler{
		controlDB: controlDB,
		cache:     cache,
	}
}

func (h *PublicBookingHandler) resolveTenantDB(r *http.Request, slugOrID string) (*control.Tenant, *tenant.TenantDB, error) {
	tenantObj, err := h.controlDB.GetTenantBySlug(r.Context(), slugOrID)
	if err != nil {
		tenantObj, err = h.controlDB.GetTenantByID(r.Context(), slugOrID)
	}
	if err != nil {
		return nil, nil, err
	}
	tdb, err := h.cache.Get(r.Context(), tenantObj.Slug)
	if err != nil {
		return nil, nil, err
	}
	return tenantObj, tdb, nil
}

func (h *PublicBookingHandler) LookupPatient(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	patientID := strings.TrimSpace(chi.URLParam(r, "patient_id"))
	if patientID == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_PATIENT_ID", "Patient ID is required")
		return
	}

	_, tdb, err := h.resolveTenantDB(r, slug)
	if err != nil {
		response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "Clinic not found")
		return
	}

	var id, name, phone, email, occupation, address string
	var age int
	var gender, bloodGroup sql.NullString

	query := `
		SELECT id, name, phone, COALESCE(email, ''), COALESCE(age, 0),
		       gender, blood_group, COALESCE(occupation, ''), COALESCE(address, '')
		FROM patients
		WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL
	`
	err = tdb.DB().QueryRowContext(r.Context(), query, patientID).Scan(
		&id, &name, &phone, &email, &age, &gender, &bloodGroup, &occupation, &address,
	)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "No registered patient found with ID "+patientID)
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to look up patient")
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"id":          id,
		"name":        name,
		"phone":       phone,
		"email":       email,
		"age":         age,
		"gender":      gender.String,
		"blood_group": bloodGroup.String,
		"occupation":  occupation,
		"address":     address,
	})
}

type PublicBookRequest struct {
	DoctorID              string  `json:"doctor_id"`
	PatientID             string  `json:"patient_id"`
	PatientName           string  `json:"patient_name"`
	PatientPhone          string  `json:"patient_phone"`
	PatientEmail          *string `json:"patient_email,omitempty"`
	Age                   int     `json:"age"`
	DateOfBirth           *string `json:"date_of_birth,omitempty"`
	Gender                *string `json:"gender,omitempty"`
	BloodGroup            *string `json:"blood_group,omitempty"`
	Occupation            string  `json:"occupation"`
	Address               string  `json:"address"`
	EmergencyContactName  *string `json:"emergency_contact_name,omitempty"`
	EmergencyContactPhone *string `json:"emergency_contact_phone,omitempty"`
	Allergies             *string `json:"allergies,omitempty"`
	ChronicConditions     *string `json:"chronic_conditions,omitempty"`
	StartsAt              string  `json:"starts_at"`
	EndsAt                string  `json:"ends_at"`
	Notes                 *string `json:"notes,omitempty"`
	CaptchaToken          *string `json:"captcha_token,omitempty"`
}

func (h *PublicBookingHandler) Book(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")

	var req PublicBookRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.PatientID = strings.TrimSpace(req.PatientID)
	req.PatientName = strings.TrimSpace(req.PatientName)
	req.PatientPhone = strings.TrimSpace(req.PatientPhone)
	req.Occupation = strings.TrimSpace(req.Occupation)
	req.Address = strings.TrimSpace(req.Address)
	req.PatientEmail = nilIfEmptyPtr(req.PatientEmail)
	req.DateOfBirth = nilIfEmptyPtr(req.DateOfBirth)
	req.Gender = sanitizeGender(req.Gender)
	req.BloodGroup = sanitizeBloodGroup(req.BloodGroup)
	req.EmergencyContactName = nilIfEmptyPtr(req.EmergencyContactName)
	req.EmergencyContactPhone = nilIfEmptyPtr(req.EmergencyContactPhone)
	req.Allergies = nilIfEmptyPtr(req.Allergies)
	req.ChronicConditions = nilIfEmptyPtr(req.ChronicConditions)

	if req.StartsAt == "" || req.EndsAt == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "starts_at and ends_at are required")
		return
	}
	if req.PatientID == "" && (req.PatientName == "" || req.PatientPhone == "") {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "Either patient_id or patient_name + patient_phone are required")
		return
	}

	// 1. Resolve clinic DB from slug or tenant ID
	tenantObj, tdb, err := h.resolveTenantDB(r, slug)
	if err != nil {
		response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "Clinic not found")
		return
	}

	// Auto-resolve doctor if not specified
	var doctorName string
	if req.DoctorID != "" {
		_ = tdb.DB().QueryRowContext(r.Context(), "SELECT name FROM users WHERE id = ?", req.DoctorID).Scan(&doctorName)
	}
	if doctorName == "" {
		_ = tdb.DB().QueryRowContext(r.Context(), "SELECT id, name FROM users WHERE role = 'doctor' LIMIT 1").Scan(&req.DoctorID, &doctorName)
		if req.DoctorID == "" {
			_ = tdb.DB().QueryRowContext(r.Context(), "SELECT id, name FROM users LIMIT 1").Scan(&req.DoctorID, &doctorName)
		}
	}
	if doctorName == "" {
		doctorName = "Attending Physician"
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
	aptID := genRandomID("apt")

	var finalPatientID, finalPatientName string

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// 2. Prevent Double-Booking
		var overlapCount int
		collisionQuery := `
			SELECT COUNT(1) FROM appointments
			WHERE doctor_id = ?
			  AND status NOT IN ('cancelled')
			  AND deleted_at IS NULL
			  AND starts_at < ? AND ends_at > ?
		`
		if err := tx.QueryRowContext(r.Context(), collisionQuery, req.DoctorID, endStr, startStr).Scan(&overlapCount); err != nil {
			return err
		}
		if overlapCount > 0 {
			return errors.New("DOUBLE_BOOKED")
		}

		// 3. Resolve existing patient by Patient ID, or register new patient with XXX-101 ID
		if req.PatientID != "" {
			err := tx.QueryRowContext(r.Context(), `
				SELECT id, name FROM patients WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL
			`, req.PatientID).Scan(&finalPatientID, &finalPatientName)
			if errors.Is(err, sql.ErrNoRows) {
				return errors.New("PATIENT_NOT_FOUND")
			}
			if err != nil {
				return err
			}
		} else {
			finalPatientID = generatePatientCode(r.Context(), tx, tenantObj.Name, tenantObj.Slug)
			finalPatientName = req.PatientName
			tags := "online_registered"
			_, err = tx.ExecContext(r.Context(), `
				INSERT INTO patients (
					id, name, phone, email, age, date_of_birth, gender, blood_group,
					occupation, address, allergies, chronic_conditions,
					emergency_contact_name, emergency_contact_phone, tags
				)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
			`,
				finalPatientID, req.PatientName, req.PatientPhone, req.PatientEmail,
				req.Age, req.DateOfBirth, req.Gender, req.BloodGroup,
				req.Occupation, req.Address, req.Allergies, req.ChronicConditions,
				req.EmergencyContactName, req.EmergencyContactPhone, tags,
			)
			if err != nil {
				return err
			}
		}

		// 4. Create appointment with approval_status = 'pending'
		notes := "[Public Online Booking - Awaiting Approval]"
		if req.Notes != nil && strings.TrimSpace(*req.Notes) != "" {
			notes += " " + strings.TrimSpace(*req.Notes)
		}

		insertQuery := `
			INSERT INTO appointments (id, doctor_id, patient_id, starts_at, ends_at, status, approval_status, notes)
			VALUES (?, ?, ?, ?, ?, 'booked', 'pending', ?)
		`
		_, err = tx.ExecContext(r.Context(), insertQuery, aptID, req.DoctorID, finalPatientID, startStr, endStr, notes)
		return err
	})

	if err != nil {
		if err.Error() == "DOUBLE_BOOKED" {
			response.Error(w, http.StatusConflict, "DOUBLE_BOOKED", "This slot was just taken. Please choose another time.")
			return
		}
		if err.Error() == "PATIENT_NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "No registered patient found with ID "+req.PatientID+". Please check your Patient ID or register as a new patient.")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"appointment_id": aptID,
		"patient_id":     finalPatientID,
		"patient_name":   finalPatientName,
		"doctor_name":    doctorName,
		"starts_at":      startStr,
		"ends_at":        endStr,
		"status":         "pending",
		"message":        "Appointment request submitted and awaiting doctor approval. Upon approval, confirmation and your Patient Portal password will be sent to your email.",
	})
}

func validateCaptcha(token *string) bool {
	if token != nil && *token == "invalid" {
		return false
	}
	return true
}

func (h *PublicBookingHandler) GetBranding(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	tenantObj, tdb, err := h.resolveTenantDB(r, slug)
	if err != nil {
		response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "Clinic not found")
		return
	}

	var clinicName, logoURL, brandColor, tagline, featuresRaw, phone, address string
	var consultationFeeCents, slotDurationMins int
	_ = tdb.DB().QueryRowContext(r.Context(), `
		SELECT COALESCE(clinic_name, ''), COALESCE(logo_url, ''), COALESCE(brand_color, '#ff4f00'),
		       COALESCE(tagline, ''), COALESCE(portal_features_json, '{}'),
		       COALESCE(phone, ''), COALESCE(address, ''),
		       COALESCE(consultation_fee_cents, 50000), COALESCE(slot_duration_mins, 20)
		FROM clinic_settings WHERE id = 1
	`).Scan(&clinicName, &logoURL, &brandColor, &tagline, &featuresRaw, &phone, &address, &consultationFeeCents, &slotDurationMins)

	if strings.TrimSpace(clinicName) == "" {
		clinicName = tenantObj.Name
	}
	if strings.TrimSpace(brandColor) == "" {
		brandColor = "#ff4f00"
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"clinic_id":              tenantObj.ID,
		"clinic_slug":            tenantObj.Slug,
		"clinic_name":            clinicName,
		"logo_url":               logoURL,
		"brand_color":            brandColor,
		"tagline":                tagline,
		"phone":                  phone,
		"address":                address,
		"consultation_fee_cents": consultationFeeCents,
		"slot_duration_mins":     slotDurationMins,
		"portal_features":        parsePortalFeatures(featuresRaw),
	})
}

func (h *PublicBookingHandler) ListDoctors(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	_, tdb, err := h.resolveTenantDB(r, slug)
	if err != nil {
		response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "Clinic not found")
		return
	}

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT u.id, u.name, COALESCE(dp.specialization, ''), COALESCE(dp.consultation_fee_cents, 0)
		FROM users u
		LEFT JOIN doctor_profiles dp ON u.id = dp.user_id
		WHERE u.role IN ('doctor', 'owner')
		ORDER BY CASE WHEN u.role = 'doctor' THEN 0 ELSE 1 END, u.name ASC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list doctors")
		return
	}
	defer rows.Close()

	type pubDoc struct {
		ID                   string `json:"id"`
		Name                 string `json:"name"`
		Specialization       string `json:"specialization"`
		ConsultationFeeCents int    `json:"consultation_fee_cents"`
	}
	docs := make([]pubDoc, 0)
	for rows.Next() {
		var d pubDoc
		if err := rows.Scan(&d.ID, &d.Name, &d.Specialization, &d.ConsultationFeeCents); err == nil {
			docs = append(docs, d)
		}
	}
	response.JSON(w, http.StatusOK, docs)
}

func (h *PublicBookingHandler) GetSlots(w http.ResponseWriter, r *http.Request) {
	slug := chi.URLParam(r, "slug")
	_, tdb, err := h.resolveTenantDB(r, slug)
	if err != nil {
		response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "Clinic not found")
		return
	}

	doctorID := strings.TrimSpace(r.URL.Query().Get("doctor_id"))
	dateStr := strings.TrimSpace(r.URL.Query().Get("date"))
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}
	targetDate, err := time.Parse("2006-01-02", dateStr)
	if err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_DATE", "date must be YYYY-MM-DD")
		return
	}

	if doctorID == "" {
		_ = tdb.DB().QueryRowContext(r.Context(), `
			SELECT id FROM users WHERE role IN ('doctor', 'owner')
			ORDER BY CASE WHEN role = 'doctor' THEN 0 ELSE 1 END LIMIT 1
		`).Scan(&doctorID)
	}
	if doctorID == "" {
		response.JSON(w, http.StatusOK, []any{})
		return
	}

	// Check if doctor is on leave on targetDate
	var leaveCount int
	_ = tdb.DB().QueryRowContext(r.Context(), `
		SELECT COUNT(*) FROM doctor_leaves WHERE doctor_id = ? AND start_date <= ? AND end_date >= ?
	`, doctorID, dateStr, dateStr).Scan(&leaveCount)
	if leaveCount > 0 {
		response.JSON(w, http.StatusOK, []any{})
		return
	}

	// Query schedule for day_of_week
	dow := int(targetDate.Weekday()) // 0=Sun..6=Sat
	var startTime, endTime string
	var slotMins int
	var isActive int
	err = tdb.DB().QueryRowContext(r.Context(), `
		SELECT start_time, end_time, slot_duration_minutes, is_active
		FROM doctor_schedules WHERE doctor_id = ? AND day_of_week = ? LIMIT 1
	`, doctorID, dow).Scan(&startTime, &endTime, &slotMins, &isActive)

	if err == sql.ErrNoRows {
		// Default fallback if no schedule configured yet (Mon-Sat 09:00-17:00)
		if dow == 0 {
			response.JSON(w, http.StatusOK, []any{})
			return
		}
		startTime = "09:00"
		endTime = "17:00"
		slotMins = 20
		isActive = 1
	} else if err != nil || isActive == 0 {
		response.JSON(w, http.StatusOK, []any{})
		return
	}
	if slotMins <= 0 {
		slotMins = 20
	}

	// Load existing booked appointments on that day for this doctor
	type busyRange struct{ start, end time.Time }
	var busy []busyRange
	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT starts_at, ends_at FROM appointments
		WHERE doctor_id = ? AND status NOT IN ('cancelled', 'no_show')
		AND substr(starts_at, 1, 10) = ?
	`, doctorID, dateStr)
	if err == nil {
		defer rows.Close()
		for rows.Next() {
			var sStr, eStr string
			if err := rows.Scan(&sStr, &eStr); err == nil {
				st, err1 := time.Parse("2006-01-02 15:04:05", sStr)
				et, err2 := time.Parse("2006-01-02 15:04:05", eStr)
				if err1 != nil {
					st, err1 = time.Parse(time.RFC3339, sStr)
				}
				if err2 != nil {
					et, err2 = time.Parse(time.RFC3339, eStr)
				}
				if err1 == nil && err2 == nil {
					busy = append(busy, busyRange{st, et})
				}
			}
		}
	}

	startClock, err1 := time.Parse("15:04", startTime)
	endClock, err2 := time.Parse("15:04", endTime)
	if err1 != nil || err2 != nil {
		response.JSON(w, http.StatusOK, []any{})
		return
	}

	cur := time.Date(targetDate.Year(), targetDate.Month(), targetDate.Day(), startClock.Hour(), startClock.Minute(), 0, 0, time.UTC)
	endBound := time.Date(targetDate.Year(), targetDate.Month(), targetDate.Day(), endClock.Hour(), endClock.Minute(), 0, 0, time.UTC)

	type slotItem struct {
		StartsAt  string `json:"starts_at"`
		EndsAt    string `json:"ends_at"`
		Label     string `json:"label"`
		Available bool   `json:"available"`
	}
	slots := make([]slotItem, 0)
	step := time.Duration(slotMins) * time.Minute
	for cur.Add(step).Compare(endBound) <= 0 {
		slotEnd := cur.Add(step)
		avail := true
		for _, b := range busy {
			if cur.Before(b.end) && slotEnd.After(b.start) {
				avail = false
				break
			}
		}
		slots = append(slots, slotItem{
			StartsAt:  cur.Format("2006-01-02 15:04:05"),
			EndsAt:    slotEnd.Format("2006-01-02 15:04:05"),
			Label:     fmt.Sprintf("%s - %s", cur.Format("03:04 PM"), slotEnd.Format("03:04 PM")),
			Available: avail,
		})
		cur = slotEnd
	}

	response.JSON(w, http.StatusOK, slots)
}
