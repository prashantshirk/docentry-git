package handler

import (
	"encoding/csv"
	"fmt"
	"net/http"

	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type ExportHandler struct{}

func NewExportHandler() *ExportHandler {
	return &ExportHandler{}
}

func (h *ExportHandler) ExportPatients(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", `attachment; filename="patients.csv"`)

	flusher, _ := w.(http.Flusher)
	csvWriter := csv.NewWriter(w)

	// Header row
	_ = csvWriter.Write([]string{"ID", "Name", "Phone", "Email", "DOB", "Gender", "Blood Group", "Allergies", "Emergency Contact", "Created At"})
	csvWriter.Flush()
	if flusher != nil {
		flusher.Flush()
	}

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, name, phone, COALESCE(email, ''), COALESCE(date_of_birth, ''),
		       COALESCE(gender, ''), COALESCE(blood_group, ''), COALESCE(allergies, ''),
		       COALESCE(emergency_contact_phone, ''), created_at
		FROM patients
		WHERE deleted_at IS NULL
		ORDER BY created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to stream patients")
		return
	}
	defer rows.Close()

	for rows.Next() {
		var id, name, phone, email, dob, gender, blood, allergies, emPhone, createdAt string
		if err := rows.Scan(&id, &name, &phone, &email, &dob, &gender, &blood, &allergies, &emPhone, &createdAt); err == nil {
			_ = csvWriter.Write([]string{id, name, phone, email, dob, gender, blood, allergies, emPhone, createdAt})
			csvWriter.Flush()
			if flusher != nil {
				flusher.Flush()
			}
		}
	}
}

func (h *ExportHandler) ExportInvoices(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", `attachment; filename="invoices.csv"`)

	flusher, _ := w.(http.Flusher)
	csvWriter := csv.NewWriter(w)

	_ = csvWriter.Write([]string{"Invoice Number", "Patient Name", "Subtotal ($)", "Discount ($)", "Tax ($)", "Total ($)", "Paid ($)", "Status", "Date"})
	csvWriter.Flush()
	if flusher != nil {
		flusher.Flush()
	}

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT i.invoice_number, p.name, i.subtotal_cents, i.discount_cents, i.tax_cents,
		       i.total_cents, i.paid_cents, i.status, i.created_at
		FROM invoices i
		JOIN patients p ON i.patient_id = p.id
		WHERE i.deleted_at IS NULL
		ORDER BY i.created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to stream invoices")
		return
	}
	defer rows.Close()

	for rows.Next() {
		var invNum, patName, status, createdAt string
		var sub, disc, tax, total, paid int
		if err := rows.Scan(&invNum, &patName, &sub, &disc, &tax, &total, &paid, &status, &createdAt); err == nil {
			_ = csvWriter.Write([]string{
				invNum, patName,
				fmt.Sprintf("%.2f", float64(sub)/100.0),
				fmt.Sprintf("%.2f", float64(disc)/100.0),
				fmt.Sprintf("%.2f", float64(tax)/100.0),
				fmt.Sprintf("%.2f", float64(total)/100.0),
				fmt.Sprintf("%.2f", float64(paid)/100.0),
				status, createdAt,
			})
			csvWriter.Flush()
			if flusher != nil {
				flusher.Flush()
			}
		}
	}
}

func (h *ExportHandler) ExportAppointments(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	w.Header().Set("Content-Type", "text/csv")
	w.Header().Set("Content-Disposition", `attachment; filename="appointments.csv"`)

	flusher, _ := w.(http.Flusher)
	csvWriter := csv.NewWriter(w)

	_ = csvWriter.Write([]string{"ID", "Doctor", "Patient", "Patient Phone", "Starts At", "Ends At", "Status", "Notes"})
	csvWriter.Flush()
	if flusher != nil {
		flusher.Flush()
	}

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT a.id, u.name as doctor_name, p.name as patient_name, p.phone as patient_phone,
		       a.starts_at, a.ends_at, a.status, COALESCE(a.notes, '')
		FROM appointments a
		JOIN users u ON a.doctor_id = u.id
		JOIN patients p ON a.patient_id = p.id
		WHERE a.deleted_at IS NULL
		ORDER BY a.starts_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to stream appointments")
		return
	}
	defer rows.Close()

	for rows.Next() {
		var id, doc, pat, phone, starts, ends, status, notes string
		if err := rows.Scan(&id, &doc, &pat, &phone, &starts, &ends, &status, &notes); err == nil {
			_ = csvWriter.Write([]string{id, doc, pat, phone, starts, ends, status, notes})
			csvWriter.Flush()
			if flusher != nil {
				flusher.Flush()
			}
		}
	}
}

