package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type PrescriptionHandler struct{}

func NewPrescriptionHandler() *PrescriptionHandler {
	return &PrescriptionHandler{}
}

// 1. MEDICINE CATALOG
type MedicineItem struct {
	ID                  string  `json:"id"`
	Name                string  `json:"name"`
	GenericName         *string `json:"generic_name,omitempty"`
	Form                string  `json:"form"`
	Strength            string  `json:"strength"`
	DefaultInstructions *string `json:"default_instructions,omitempty"`
}

func (h *PrescriptionHandler) ListMedicines(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	query := `SELECT id, name, generic_name, form, strength, default_instructions FROM medicine_library WHERE is_active = 1 ORDER BY name ASC`
	rows, err := tdb.DB().QueryContext(r.Context(), query)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query medicines")
		return
	}
	defer rows.Close()

	list := make([]MedicineItem, 0)
	for rows.Next() {
		var m MedicineItem
		if err := rows.Scan(&m.ID, &m.Name, &m.GenericName, &m.Form, &m.Strength, &m.DefaultInstructions); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan medicine")
			return
		}
		list = append(list, m)
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *PrescriptionHandler) CreateMedicine(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req MedicineItem
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" || req.Form == "" || req.Strength == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "name, form, and strength are required")
		return
	}

	id := genRandomID("med")
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `INSERT INTO medicine_library (id, name, generic_name, form, strength, default_instructions) VALUES (?, ?, ?, ?, ?, ?)`
		_, err := tx.ExecContext(r.Context(), query, id, req.Name, req.GenericName, req.Form, req.Strength, req.DefaultInstructions)
		if err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "medicine", id, "Added medicine "+req.Name))
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to add medicine")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{"id": id, "name": req.Name})
}

// 2. PRESCRIPTIONS
type PrescriptionItemPayload struct {
	MedicineName string `json:"medicine_name"`
	Dosage       string `json:"dosage"`
	Frequency    string `json:"frequency"`
	Duration     string `json:"duration"`
	Instructions string `json:"instructions"`
}

type CreatePrescriptionPayload struct {
	ConsultationID *string                   `json:"consultation_id,omitempty"`
	PatientID      string                    `json:"patient_id"`
	DoctorID       string                    `json:"doctor_id"`
	Instructions   *string                   `json:"instructions,omitempty"`
	Items          []PrescriptionItemPayload `json:"items"`
}

type FullPrescription struct {
	ID             string                    `json:"id"`
	ConsultationID *string                   `json:"consultation_id,omitempty"`
	PatientID      string                    `json:"patient_id"`
	PatientName    string                    `json:"patient_name"`
	DoctorID       string                    `json:"doctor_id"`
	DoctorName     string                    `json:"doctor_name"`
	Instructions   *string                   `json:"instructions,omitempty"`
	CreatedAt      string                    `json:"created_at"`
	Items          []PrescriptionItemPayload `json:"items"`
}

func (h *PrescriptionHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreatePrescriptionPayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	if req.PatientID == "" || req.DoctorID == "" || len(req.Items) == 0 {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "patient_id, doctor_id, and at least one item are required")
		return
	}

	rxID := genRandomID("rx")
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// Insert prescription parent
		query := `INSERT INTO prescriptions (id, consultation_id, patient_id, doctor_id, instructions) VALUES (?, ?, ?, ?, ?)`
		_, err := tx.ExecContext(r.Context(), query, rxID, req.ConsultationID, req.PatientID, req.DoctorID, req.Instructions)
		if err != nil {
			return err
		}

		// Insert prescription items
		stmt, err := tx.PrepareContext(r.Context(), `
			INSERT INTO prescription_items (id, prescription_id, medicine_name, dosage, frequency, duration, instructions)
			VALUES (?, ?, ?, ?, ?, ?, ?)
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, item := range req.Items {
			itemID := genRandomID("rxi")
			if _, err := stmt.ExecContext(r.Context(), itemID, rxID, item.MedicineName, item.Dosage, item.Frequency, item.Duration, item.Instructions); err != nil {
				return err
			}
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "prescription", rxID, "Issued prescription"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to issue prescription")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{"id": rxID, "item_count": len(req.Items)})
}

func (h *PrescriptionHandler) Get(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	rxID := chi.URLParam(r, "id")

	query := `
		SELECT p.id, p.consultation_id, p.patient_id, pt.name as patient_name,
		       p.doctor_id, u.name as doctor_name, p.instructions, p.created_at
		FROM prescriptions p
		JOIN patients pt ON p.patient_id = pt.id
		JOIN users u ON p.doctor_id = u.id
		WHERE p.id = ?
	`
	var rx FullPrescription
	err := tdb.DB().QueryRowContext(r.Context(), query, rxID).Scan(
		&rx.ID, &rx.ConsultationID, &rx.PatientID, &rx.PatientName,
		&rx.DoctorID, &rx.DoctorName, &rx.Instructions, &rx.CreatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Prescription not found")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query prescription")
		return
	}

	// Fetch items
	itemQuery := `SELECT medicine_name, dosage, frequency, duration, COALESCE(instructions, '') FROM prescription_items WHERE prescription_id = ?`
	rows, err := tdb.DB().QueryContext(r.Context(), itemQuery, rxID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query items")
		return
	}
	defer rows.Close()

	rx.Items = make([]PrescriptionItemPayload, 0)
	for rows.Next() {
		var item PrescriptionItemPayload
		if err := rows.Scan(&item.MedicineName, &item.Dosage, &item.Frequency, &item.Duration, &item.Instructions); err == nil {
			rx.Items = append(rx.Items, item)
		}
	}

	response.JSON(w, http.StatusOK, rx)
}

func (h *PrescriptionHandler) ListByPatient(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := r.URL.Query().Get("patient_id")
	if patientID == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_PATIENT", "patient_id is required")
		return
	}

	query := `
		SELECT p.id, p.consultation_id, p.patient_id, pt.name as patient_name,
		       p.doctor_id, u.name as doctor_name, p.instructions, p.created_at
		FROM prescriptions p
		JOIN patients pt ON p.patient_id = pt.id
		JOIN users u ON p.doctor_id = u.id
		WHERE p.patient_id = ?
		ORDER BY p.created_at DESC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, patientID)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list prescriptions")
		return
	}
	defer rows.Close()

	list := make([]FullPrescription, 0)
	for rows.Next() {
		var rx FullPrescription
		if err := rows.Scan(&rx.ID, &rx.ConsultationID, &rx.PatientID, &rx.PatientName, &rx.DoctorID, &rx.DoctorName, &rx.Instructions, &rx.CreatedAt); err == nil {
			list = append(list, rx)
		}
	}

	response.JSON(w, http.StatusOK, list)
}
