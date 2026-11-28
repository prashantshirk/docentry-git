package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type QueueHandler struct{}

func NewQueueHandler() *QueueHandler {
	return &QueueHandler{}
}

type TokenItem struct {
	ID          string  `json:"id"`
	QueueDate   string  `json:"queue_date"`
	TokenNumber int     `json:"token_number"`
	PatientID   string  `json:"patient_id"`
	PatientName string  `json:"patient_name"`
	DoctorID    *string `json:"doctor_id,omitempty"`
	DoctorName  *string `json:"doctor_name,omitempty"`
	Status      string  `json:"status"`
	CreatedAt   string  `json:"created_at"`
}

func (h *QueueHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	dateStr := r.URL.Query().Get("date")
	if dateStr == "" {
		dateStr = time.Now().Format("2006-01-02")
	}

	query := `
		SELECT q.id, q.queue_date, q.token_number, q.patient_id, p.name as patient_name,
		       q.doctor_id, u.name as doctor_name, q.status, q.created_at
		FROM queue_tokens q
		JOIN patients p ON q.patient_id = p.id
		LEFT JOIN users u ON q.doctor_id = u.id
		WHERE q.queue_date = ?
		ORDER BY q.token_number ASC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, dateStr)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query queue")
		return
	}
	defer rows.Close()

	tokens := make([]TokenItem, 0)
	for rows.Next() {
		var t TokenItem
		if err := rows.Scan(
			&t.ID, &t.QueueDate, &t.TokenNumber, &t.PatientID, &t.PatientName,
			&t.DoctorID, &t.DoctorName, &t.Status, &t.CreatedAt,
		); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to scan token")
			return
		}
		tokens = append(tokens, t)
	}

	response.JSON(w, http.StatusOK, tokens)
}

type IssueTokenRequest struct {
	PatientID string  `json:"patient_id"`
	DoctorID  *string `json:"doctor_id,omitempty"`
	Date      *string `json:"date,omitempty"` // defaults to today
}

func (h *QueueHandler) IssueToken(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req IssueTokenRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.PatientID = strings.TrimSpace(req.PatientID)
	if req.PatientID == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_PATIENT", "patient_id is required")
		return
	}

	var canonicalPatientID string
	if err := tdb.DB().QueryRowContext(r.Context(), `SELECT id FROM patients WHERE UPPER(id) = UPPER(?) AND deleted_at IS NULL`, req.PatientID).Scan(&canonicalPatientID); err != nil {
		response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "No registered patient found with ID "+req.PatientID)
		return
	}
	req.PatientID = canonicalPatientID

	queueDate := time.Now().Format("2006-01-02")
	if req.Date != nil && *req.Date != "" {
		queueDate = *req.Date
	}

	tokenID := genRandomID("tok")
	var nextToken int

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// Calculate next sequential daily token number
		err := tx.QueryRowContext(r.Context(), `SELECT COALESCE(MAX(token_number), 0) + 1 FROM queue_tokens WHERE queue_date = ?`, queueDate).Scan(&nextToken)
		if err != nil {
			return err
		}

		insertQuery := `
			INSERT INTO queue_tokens (id, queue_date, token_number, patient_id, doctor_id, status)
			VALUES (?, ?, ?, ?, ?, 'waiting')
		`
		_, err = tx.ExecContext(r.Context(), insertQuery, tokenID, queueDate, nextToken, req.PatientID, req.DoctorID)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "queue_token", tokenID, "Issued walk-in token"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to issue token")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{
		"id":           tokenID,
		"queue_date":   queueDate,
		"token_number": nextToken,
		"status":       "waiting",
	})
}

type UpdateTokenRequest struct {
	Status string `json:"status"` // waiting, in_consult, completed, cancelled
}

func (h *QueueHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	tokenID := chi.URLParam(r, "id")

	var req UpdateTokenRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Status = strings.ToLower(strings.TrimSpace(req.Status))
	validStatuses := map[string]bool{"waiting": true, "in_consult": true, "completed": true, "cancelled": true}
	if !validStatuses[req.Status] {
		response.Error(w, http.StatusBadRequest, "INVALID_STATUS", "Invalid token status")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		res, err := tx.ExecContext(r.Context(), `UPDATE queue_tokens SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, req.Status, tokenID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n == 0 {
			return errors.New("NOT_FOUND")
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "UPDATE", "queue_token", tokenID, "Updated token to "+req.Status))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Token not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

