package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type ConsultationHandler struct{}

func NewConsultationHandler() *ConsultationHandler {
	return &ConsultationHandler{}
}

type ConsultationItem struct {
	ID              string  `json:"id"`
	AppointmentID   *string `json:"appointment_id,omitempty"`
	PatientID       string  `json:"patient_id"`
	PatientName     string  `json:"patient_name"`
	DoctorID        string  `json:"doctor_id"`
	DoctorName      string  `json:"doctor_name"`
	VitalsJSON      *string `json:"vitals_json,omitempty"`
	ChiefComplaint  string  `json:"chief_complaint"`
	SOAPSubjective  *string `json:"soap_subjective,omitempty"`
	SOAPObjective   *string `json:"soap_objective,omitempty"`
	SOAPAssessment  *string `json:"soap_assessment,omitempty"`
	SOAPPlan        *string `json:"soap_plan,omitempty"`
	Diagnosis       *string `json:"diagnosis,omitempty"`
	FollowUpDate    *string `json:"follow_up_date,omitempty"`
	CreatedAt       string  `json:"created_at"`
	UpdatedAt       string  `json:"updated_at"`
}

func (h *ConsultationHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	patientID := r.URL.Query().Get("patient_id")
	doctorID := r.URL.Query().Get("doctor_id")

	limit := 20
	if l := r.URL.Query().Get("limit"); l != "" {
		if n, err := strconv.Atoi(l); err == nil && n > 0 {
			if n > 100 {
				n = 100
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

	if patientID != "" {
		conditions = append(conditions, "c.patient_id = ?")
		args = append(args, patientID)
	}
	if doctorID != "" {
		conditions = append(conditions, "c.doctor_id = ?")
		args = append(args, doctorID)
	}

	whereClause := ""
	if len(conditions) > 0 {
		whereClause = "WHERE " + strings.Join(conditions, " AND ")
	}

	query := fmt.Sprintf(`
		SELECT c.id, c.appointment_id, c.patient_id, p.name as patient_name,
		       c.doctor_id, u.name as doctor_name, c.vitals_json, c.chief_complaint,
		       c.soap_subjective, c.soap_objective, c.soap_assessment, c.soap_plan,
		       c.diagnosis, c.follow_up_date, c.created_at, c.updated_at
		FROM consultations c
		JOIN patients p ON c.patient_id = p.id
		JOIN users u ON c.doctor_id = u.id
		%s
		ORDER BY c.created_at DESC
		LIMIT ? OFFSET ?
	`, whereClause)

	args = append(args, limit, offset)

	rows, err := tdb.DB().QueryContext(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query consultations")
		return
	}
	defer rows.Close()

	list := make([]ConsultationItem, 0)
	for rows.Next() {
		var c ConsultationItem
		if err := rows.Scan(
			&c.ID, &c.AppointmentID, &c.PatientID, &c.PatientName,
			&c.DoctorID, &c.DoctorName, &c.VitalsJSON, &c.ChiefComplaint,
			&c.SOAPSubjective, &c.SOAPObjective, &c.SOAPAssessment, &c.SOAPPlan,
			&c.Diagnosis, &c.FollowUpDate, &c.CreatedAt, &c.UpdatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan consultation")
			return
		}
		list = append(list, c)
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *ConsultationHandler) Get(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	consultID := chi.URLParam(r, "id")

	query := `
		SELECT c.id, c.appointment_id, c.patient_id, p.name as patient_name,
		       c.doctor_id, u.name as doctor_name, c.vitals_json, c.chief_complaint,
		       c.soap_subjective, c.soap_objective, c.soap_assessment, c.soap_plan,
		       c.diagnosis, c.follow_up_date, c.created_at, c.updated_at
		FROM consultations c
		JOIN patients p ON c.patient_id = p.id
		JOIN users u ON c.doctor_id = u.id
		WHERE c.id = ?
	`
	var c ConsultationItem
	err := tdb.DB().QueryRowContext(r.Context(), query, consultID).Scan(
		&c.ID, &c.AppointmentID, &c.PatientID, &c.PatientName,
		&c.DoctorID, &c.DoctorName, &c.VitalsJSON, &c.ChiefComplaint,
		&c.SOAPSubjective, &c.SOAPObjective, &c.SOAPAssessment, &c.SOAPPlan,
		&c.Diagnosis, &c.FollowUpDate, &c.CreatedAt, &c.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Consultation not found")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query consultation")
		return
	}

	response.JSON(w, http.StatusOK, c)
}

type CreateConsultationPayload struct {
	AppointmentID  *string `json:"appointment_id,omitempty"`
	PatientID      string  `json:"patient_id"`
	DoctorID       string  `json:"doctor_id"`
	VitalsJSON     *string `json:"vitals_json,omitempty"`
	ChiefComplaint string  `json:"chief_complaint"`
	SOAPSubjective *string `json:"soap_subjective,omitempty"`
	SOAPObjective  *string `json:"soap_objective,omitempty"`
	SOAPAssessment *string `json:"soap_assessment,omitempty"`
	SOAPPlan       *string `json:"soap_plan,omitempty"`
	Diagnosis      *string `json:"diagnosis,omitempty"`
	FollowUpDate   *string `json:"follow_up_date,omitempty"`
}

func (h *ConsultationHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreateConsultationPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.ChiefComplaint = strings.TrimSpace(req.ChiefComplaint)
	if req.PatientID == "" || req.DoctorID == "" || req.ChiefComplaint == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "patient_id, doctor_id, and chief_complaint are required")
		return
	}

	id := genRandomID("cns")
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `
			INSERT INTO consultations (id, appointment_id, patient_id, doctor_id, vitals_json,
			                          chief_complaint, soap_subjective, soap_objective,
			                          soap_assessment, soap_plan, diagnosis, follow_up_date)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`
		_, err := tx.ExecContext(r.Context(), query,
			id, req.AppointmentID, req.PatientID, req.DoctorID, req.VitalsJSON,
			req.ChiefComplaint, req.SOAPSubjective, req.SOAPObjective,
			req.SOAPAssessment, req.SOAPPlan, req.Diagnosis, req.FollowUpDate,
		)
		if err != nil {
			return err
		}

		// If linked to an appointment, mark appointment status as 'completed'
		if req.AppointmentID != nil && *req.AppointmentID != "" {
			_, _ = tx.ExecContext(r.Context(), `UPDATE appointments SET status = 'completed', updated_at = CURRENT_TIMESTAMP WHERE id = ?`, *req.AppointmentID)
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "consultation", id, "Completed visit for patient "+req.PatientID))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save consultation")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{"id": id, "success": true})
}

