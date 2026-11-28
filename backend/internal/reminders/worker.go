package reminders

import (
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"fmt"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

type Worker struct {
	provider MessageProvider
}

func NewWorker(provider MessageProvider) *Worker {
	if provider == nil {
		provider = NewClickToSendProvider()
	}
	return &Worker{provider: provider}
}

func (w *Worker) ProcessTenantReminders(ctx context.Context, tdb *tenant.TenantDB, clinicName string) (int, error) {
	now := time.Now().UTC()
	in24h := now.Add(24 * time.Hour)

	nowStr := now.Format("2006-01-02 15:04:05")
	in24hStr := in24h.Format("2006-01-02 15:04:05")

	// 1. Find upcoming appointments without reminders
	query := `
		SELECT a.id, a.patient_id, p.name as patient_name, p.phone as patient_phone,
		       u.name as doctor_name, a.starts_at
		FROM appointments a
		JOIN patients p ON a.patient_id = p.id
		JOIN users u ON a.doctor_id = u.id
		LEFT JOIN reminders r ON r.appointment_id = a.id AND r.reminder_type = 'appointment'
		WHERE a.starts_at BETWEEN ? AND ?
		  AND a.status = 'booked'
		  AND a.deleted_at IS NULL
		  AND r.id IS NULL
	`
	rows, err := tdb.DB().QueryContext(ctx, query, nowStr, in24hStr)
	if err != nil {
		return 0, fmt.Errorf("query upcoming appointments: %w", err)
	}
	defer rows.Close()

	type apptReminder struct {
		apptID      string
		patientID   string
		patientName string
		phone       string
		doctorName  string
		startsAt    string
	}

	var candidates []apptReminder
	for rows.Next() {
		var c apptReminder
		if err := rows.Scan(&c.apptID, &c.patientID, &c.patientName, &c.phone, &c.doctorName, &c.startsAt); err == nil {
			candidates = append(candidates, c)
		}
	}

	if len(candidates) == 0 {
		return 0, nil
	}

	createdCount := 0
	err = tdb.WriteTx(ctx, func(tx *sql.Tx) error {
		stmt, err := tx.PrepareContext(ctx, `
			INSERT INTO reminders (id, patient_id, appointment_id, reminder_type, channel, status, message, click_to_send_url, scheduled_for)
			VALUES (?, ?, ?, 'appointment', 'whatsapp', 'generated', ?, ?, ?)
		`)
		if err != nil {
			return err
		}
		defer stmt.Close()

		for _, c := range candidates {
			remID := genRandomID("rem")
			msg := fmt.Sprintf("Hello %s, this is a reminder for your appointment with %s at %s on %s. Reply to confirm or reschedule.",
				c.patientName, c.doctorName, clinicName, c.startsAt)
			link := w.provider.GenerateLink("whatsapp", c.phone, msg)

			if _, err := stmt.ExecContext(ctx, remID, c.patientID, c.apptID, msg, link, c.startsAt); err != nil {
				return err
			}
			createdCount++
		}
		return nil
	})

	return createdCount, err
}

func genRandomID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s_%s", prefix, hex.EncodeToString(b))
}

