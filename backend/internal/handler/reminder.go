package handler

import (
	"database/sql"
	"net/http"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/reminders"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type ReminderHandler struct {
	worker *reminders.Worker
}

func NewReminderHandler(worker *reminders.Worker) *ReminderHandler {
	return &ReminderHandler{worker: worker}
}

type ReminderItem struct {
	ID             string  `json:"id"`
	PatientID      string  `json:"patient_id"`
	PatientName    string  `json:"patient_name"`
	PatientPhone   string  `json:"patient_phone"`
	AppointmentID  *string `json:"appointment_id,omitempty"`
	ReminderType   string  `json:"reminder_type"`
	Channel        string  `json:"channel"`
	Status         string  `json:"status"`
	Message        string  `json:"message"`
	ClickToSendURL string  `json:"click_to_send_url"`
	ScheduledFor   string  `json:"scheduled_for"`
	SentAt         *string `json:"sent_at,omitempty"`
	CreatedAt      string  `json:"created_at"`
}

func (h *ReminderHandler) List(w http.ResponseWriter, r *http.Request) {
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	// Trigger on-demand generation check before listing
	_, _ = h.worker.ProcessTenantReminders(r.Context(), tdb, tenant.Name)

	status := r.URL.Query().Get("status")
	whereClause := ""
	var args []any
	if status != "" {
		whereClause = "WHERE r.status = ?"
		args = append(args, status)
	}

	query := `
		SELECT r.id, r.patient_id, p.name as patient_name, p.phone as patient_phone,
		       r.appointment_id, r.reminder_type, r.channel, r.status, r.message,
		       COALESCE(r.click_to_send_url, ''), r.scheduled_for, r.sent_at, r.created_at
		FROM reminders r
		JOIN patients p ON r.patient_id = p.id
		` + whereClause + `
		ORDER BY r.scheduled_for ASC
		LIMIT 50
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query reminders")
		return
	}
	defer rows.Close()

	list := make([]ReminderItem, 0)
	for rows.Next() {
		var item ReminderItem
		if err := rows.Scan(
			&item.ID, &item.PatientID, &item.PatientName, &item.PatientPhone,
			&item.AppointmentID, &item.ReminderType, &item.Channel, &item.Status,
			&item.Message, &item.ClickToSendURL, &item.ScheduledFor, &item.SentAt, &item.CreatedAt,
		); err == nil {
			list = append(list, item)
		}
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *ReminderHandler) MarkSent(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	reminderID := chi.URLParam(r, "id")

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		_, err := tx.ExecContext(r.Context(), `UPDATE reminders SET status = 'sent', sent_at = CURRENT_TIMESTAMP WHERE id = ?`, reminderID)
		if err != nil {
			return err
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "UPDATE", "reminder", reminderID, "Marked reminder sent"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to update reminder")
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

