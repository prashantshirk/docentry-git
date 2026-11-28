package handler

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"unicode"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type PatientHandler struct{}

func NewPatientHandler() *PatientHandler {
	return &PatientHandler{}
}

type Patient struct {
	ID                       string  `json:"id"`
	Name                     string  `json:"name"`
	Phone                    string  `json:"phone"`
	Email                    *string `json:"email,omitempty"`
	Age                      int     `json:"age"`
	DateOfBirth              *string `json:"date_of_birth,omitempty"`
	Gender                   *string `json:"gender,omitempty"`
	BloodGroup               *string `json:"blood_group,omitempty"`
	Occupation               string  `json:"occupation"`
	Address                  string  `json:"address"`
	Allergies                *string `json:"allergies,omitempty"`
	ChronicConditions        *string `json:"chronic_conditions,omitempty"`
	EmergencyContactName     *string `json:"emergency_contact_name,omitempty"`
	EmergencyContactPhone    *string `json:"emergency_contact_phone,omitempty"`
	EmergencyContactRelation *string `json:"emergency_contact_relation,omitempty"`
	Tags                     *string `json:"tags,omitempty"`
	Notes                    *string `json:"notes,omitempty"`
	CreatedAt                string  `json:"created_at"`
	UpdatedAt                string  `json:"updated_at"`
}

type rowQuerier interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

// clinicPrefix builds a 3-letter uppercase prefix from the clinic name or slug (e.g., "Prashant Family Healthcare" -> "PFH").
func clinicPrefix(clinicName, clinicSlug string) string {
	var letters []rune

	// First try initials of words in clinicName
	words := strings.FieldsFunc(strings.TrimSpace(clinicName), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	for _, w := range words {
		for _, r := range w {
			if unicode.IsLetter(r) {
				letters = append(letters, unicode.ToUpper(r))
				break
			}
		}
		if len(letters) == 3 {
			break
		}
	}

	// If fewer than 3 words, fill from remaining letters of clinicName
	if len(letters) < 3 {
		letters = nil
		for _, r := range clinicName {
			if unicode.IsLetter(r) {
				letters = append(letters, unicode.ToUpper(r))
				if len(letters) == 3 {
					break
				}
			}
		}
	}

	// Fallback to slug letters
	if len(letters) < 3 {
		for _, r := range clinicSlug {
			if unicode.IsLetter(r) {
				letters = append(letters, unicode.ToUpper(r))
				if len(letters) == 3 {
					break
				}
			}
		}
	}

	for len(letters) < 3 {
		letters = append(letters, 'C')
	}

	return string(letters[:3])
}

func generatePatientCode(ctx context.Context, q rowQuerier, clinicName, clinicSlug string) string {
	prefix := clinicPrefix(clinicName, clinicSlug)
	var count int
	_ = q.QueryRowContext(ctx, `SELECT COUNT(1) FROM patients`).Scan(&count)

	seq := count + 101
	for i := 0; i < 1000; i++ {
		candidate := fmt.Sprintf("%s-%03d", prefix, seq+i)
		var exists int
		if err := q.QueryRowContext(ctx, `SELECT COUNT(1) FROM patients WHERE UPPER(id) = UPPER(?)`, candidate).Scan(&exists); err == nil && exists == 0 {
			return candidate
		}
	}
	return fmt.Sprintf("%s-%d", prefix, seq+1000)
}

func nilIfEmptyPtr(s *string) *string {
	if s == nil {
		return nil
	}
	trimmed := strings.TrimSpace(*s)
	if trimmed == "" {
		return nil
	}
	return &trimmed
}

func sanitizeGender(g *string) *string {
	v := nilIfEmptyPtr(g)
	if v == nil {
		return nil
	}
	low := strings.ToLower(*v)
	switch low {
	case "male", "female", "other", "unspecified":
		return &low
	default:
		u := "unspecified"
		return &u
	}
}

func sanitizeBloodGroup(bg *string) *string {
	v := nilIfEmptyPtr(bg)
	if v == nil {
		return nil
	}
	up := strings.ToUpper(*v)
	switch up {
	case "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-":
		return &up
	case "UNKNOWN":
		u := "unknown"
		return &u
	default:
		u := "unknown"
		return &u
	}
}

func (h *PatientHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	limit := 50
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

	search := strings.TrimSpace(r.URL.Query().Get("q"))
	if search == "" {
		search = strings.TrimSpace(r.URL.Query().Get("search"))
	}

	var rows *sql.Rows
	var err error

	if search != "" {
		likePattern := "%" + search + "%"
		query := `
			SELECT id, name, phone, email, COALESCE(age, 0), date_of_birth, gender, blood_group,
			       COALESCE(occupation, ''), COALESCE(address, ''),
			       allergies, chronic_conditions, emergency_contact_name, emergency_contact_phone,
			       emergency_contact_relation, tags, notes, created_at, updated_at
			FROM patients
			WHERE deleted_at IS NULL
			  AND (UPPER(id) LIKE UPPER(?) OR UPPER(name) LIKE UPPER(?) OR phone LIKE ? OR UPPER(COALESCE(email, '')) LIKE UPPER(?))
			ORDER BY created_at DESC
			LIMIT ? OFFSET ?
		`
		rows, err = tdb.DB().QueryContext(r.Context(), query, likePattern, likePattern, likePattern, likePattern, limit, offset)
	} else {
		query := `
			SELECT id, name, phone, email, COALESCE(age, 0), date_of_birth, gender, blood_group,
			       COALESCE(occupation, ''), COALESCE(address, ''),
			       allergies, chronic_conditions, emergency_contact_name, emergency_contact_phone,
			       emergency_contact_relation, tags, notes, created_at, updated_at
			FROM patients
			WHERE deleted_at IS NULL
			ORDER BY created_at DESC
			LIMIT ? OFFSET ?
		`
		rows, err = tdb.DB().QueryContext(r.Context(), query, limit, offset)
	}

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query patients")
		return
	}
	defer rows.Close()

	patients := make([]Patient, 0)
	for rows.Next() {
		var p Patient
		if err := rows.Scan(
			&p.ID, &p.Name, &p.Phone, &p.Email, &p.Age, &p.DateOfBirth, &p.Gender, &p.BloodGroup,
			&p.Occupation, &p.Address,
			&p.Allergies, &p.ChronicConditions, &p.EmergencyContactName, &p.EmergencyContactPhone,
			&p.EmergencyContactRelation, &p.Tags, &p.Notes, &p.CreatedAt, &p.UpdatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan patient row")
			return
		}
		patients = append(patients, p)
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"patients": patients,
		"limit":    limit,
		"offset":   offset,
		"count":    len(patients),
	})
}

func (h *PatientHandler) Get(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := strings.TrimSpace(chi.URLParam(r, "id"))

	query := `
		SELECT id, name, phone, email, COALESCE(age, 0), date_of_birth, gender, blood_group,
		       COALESCE(occupation, ''), COALESCE(address, ''),
		       allergies, chronic_conditions, emergency_contact_name, emergency_contact_phone,
		       emergency_contact_relation, tags, notes, created_at, updated_at
		FROM patients
		WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL
	`
	var p Patient
	err := tdb.DB().QueryRowContext(r.Context(), query, patientID).Scan(
		&p.ID, &p.Name, &p.Phone, &p.Email, &p.Age, &p.DateOfBirth, &p.Gender, &p.BloodGroup,
		&p.Occupation, &p.Address,
		&p.Allergies, &p.ChronicConditions, &p.EmergencyContactName, &p.EmergencyContactPhone,
		&p.EmergencyContactRelation, &p.Tags, &p.Notes, &p.CreatedAt, &p.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Patient not found")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query patient")
		return
	}

	response.JSON(w, http.StatusOK, p)
}

type PatientPayload struct {
	Name                     string  `json:"name"`
	Phone                    string  `json:"phone"`
	Email                    *string `json:"email,omitempty"`
	Age                      int     `json:"age"`
	DateOfBirth              *string `json:"date_of_birth,omitempty"`
	Gender                   *string `json:"gender,omitempty"`
	BloodGroup               *string `json:"blood_group,omitempty"`
	Occupation               string  `json:"occupation"`
	Address                  string  `json:"address"`
	Allergies                *string `json:"allergies,omitempty"`
	ChronicConditions        *string `json:"chronic_conditions,omitempty"`
	EmergencyContactName     *string `json:"emergency_contact_name,omitempty"`
	EmergencyContactPhone    *string `json:"emergency_contact_phone,omitempty"`
	EmergencyContactRelation *string `json:"emergency_contact_relation,omitempty"`
	Tags                     *string `json:"tags,omitempty"`
	Notes                    *string `json:"notes,omitempty"`
}

func (h *PatientHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tenantObj, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req PatientPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Phone = strings.TrimSpace(req.Phone)
	req.Occupation = strings.TrimSpace(req.Occupation)
	req.Address = strings.TrimSpace(req.Address)
	req.Email = nilIfEmptyPtr(req.Email)
	req.DateOfBirth = nilIfEmptyPtr(req.DateOfBirth)
	req.Gender = sanitizeGender(req.Gender)
	req.BloodGroup = sanitizeBloodGroup(req.BloodGroup)
	req.Allergies = nilIfEmptyPtr(req.Allergies)
	req.ChronicConditions = nilIfEmptyPtr(req.ChronicConditions)
	req.EmergencyContactName = nilIfEmptyPtr(req.EmergencyContactName)
	req.EmergencyContactPhone = nilIfEmptyPtr(req.EmergencyContactPhone)
	req.EmergencyContactRelation = nilIfEmptyPtr(req.EmergencyContactRelation)
	req.Tags = nilIfEmptyPtr(req.Tags)
	req.Notes = nilIfEmptyPtr(req.Notes)

	if req.Name == "" || req.Phone == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "Patient name and phone are required")
		return
	}

	clinicName := ""
	clinicSlug := ""
	if tenantObj != nil {
		clinicName = tenantObj.Name
		clinicSlug = tenantObj.Slug
	}

	var id string
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		id = generatePatientCode(r.Context(), tx, clinicName, clinicSlug)

		query := `
			INSERT INTO patients (
				id, name, phone, email, age, date_of_birth, gender, blood_group,
				occupation, address,
				allergies, chronic_conditions, emergency_contact_name,
				emergency_contact_phone, emergency_contact_relation, tags, notes
			)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`
		_, err := tx.ExecContext(r.Context(), query,
			id, req.Name, req.Phone, req.Email, req.Age, req.DateOfBirth, req.Gender, req.BloodGroup,
			req.Occupation, req.Address,
			req.Allergies, req.ChronicConditions, req.EmergencyContactName,
			req.EmergencyContactPhone, req.EmergencyContactRelation, req.Tags, req.Notes,
		)
		if err != nil {
			return err
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "CREATE", "patient", id, "Registered patient "+req.Name))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save patient: "+err.Error())
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"id":         id,
		"name":       req.Name,
		"phone":      req.Phone,
		"email":      req.Email,
		"age":        req.Age,
		"occupation": req.Occupation,
		"address":    req.Address,
	})
}

func (h *PatientHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := strings.TrimSpace(chi.URLParam(r, "id"))

	var req PatientPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Gender = sanitizeGender(req.Gender)
	req.BloodGroup = sanitizeBloodGroup(req.BloodGroup)
	req.Email = nilIfEmptyPtr(req.Email)
	req.DateOfBirth = nilIfEmptyPtr(req.DateOfBirth)

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var canonicalID string
		err := tx.QueryRowContext(r.Context(), `SELECT id FROM patients WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL`, patientID).Scan(&canonicalID)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("NOT_FOUND")
		}
		if err != nil {
			return err
		}

		query := `
			UPDATE patients SET
				name = COALESCE(NULLIF(?, ''), name),
				phone = COALESCE(NULLIF(?, ''), phone),
				email = COALESCE(?, email),
				age = CASE WHEN ? > 0 THEN ? ELSE age END,
				date_of_birth = COALESCE(?, date_of_birth),
				gender = COALESCE(?, gender),
				blood_group = COALESCE(?, blood_group),
				occupation = COALESCE(NULLIF(?, ''), occupation),
				address = COALESCE(NULLIF(?, ''), address),
				allergies = COALESCE(?, allergies),
				chronic_conditions = COALESCE(?, chronic_conditions),
				emergency_contact_name = COALESCE(?, emergency_contact_name),
				emergency_contact_phone = COALESCE(?, emergency_contact_phone),
				emergency_contact_relation = COALESCE(?, emergency_contact_relation),
				tags = COALESCE(?, tags),
				notes = COALESCE(?, notes),
				updated_at = CURRENT_TIMESTAMP
			WHERE id = ?
		`
		_, err = tx.ExecContext(r.Context(), query,
			strings.TrimSpace(req.Name), strings.TrimSpace(req.Phone), req.Email,
			req.Age, req.Age,
			req.DateOfBirth, req.Gender, req.BloodGroup,
			strings.TrimSpace(req.Occupation), strings.TrimSpace(req.Address),
			req.Allergies, req.ChronicConditions, req.EmergencyContactName,
			req.EmergencyContactPhone, req.EmergencyContactRelation, req.Tags, req.Notes,
			canonicalID,
		)
		if err != nil {
			return err
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "UPDATE", "patient", canonicalID, "Updated patient demographics"))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Patient not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

func (h *PatientHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := strings.TrimSpace(chi.URLParam(r, "id"))

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		res, err := tx.ExecContext(r.Context(), `UPDATE patients SET deleted_at = CURRENT_TIMESTAMP WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL`, patientID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n == 0 {
			return errors.New("NOT_FOUND")
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "DELETE", "patient", patientID, "Soft-deleted patient"))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Patient not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}
