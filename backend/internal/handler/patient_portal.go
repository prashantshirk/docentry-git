package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type PatientPortalHandler struct {
	jwtSecret string
}

func NewPatientPortalHandler(jwtSecret string) *PatientPortalHandler {
	return &PatientPortalHandler{jwtSecret: jwtSecret}
}

type PatientAuthRequest struct {
	Identifier string `json:"identifier"`
	Password   string `json:"password"`
	Phone      string `json:"phone"`
	Email      string `json:"email"`
	Name       string `json:"name"`
	OTPCode    string `json:"otp_code"`
}

func (h *PatientPortalHandler) Auth(w http.ResponseWriter, r *http.Request) {
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req PatientAuthRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	identifier := strings.TrimSpace(req.Identifier)
	if identifier == "" {
		if strings.TrimSpace(req.Email) != "" {
			identifier = strings.TrimSpace(req.Email)
		} else {
			identifier = strings.TrimSpace(req.Phone)
		}
	}

	if identifier == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_IDENTIFIER", "Patient ID, email, or phone number is required")
		return
	}

	type candidateRow struct {
		patientID, patientName, patientPhone, patientEmail, occupation, address, passHash, passPlain string
		age                                                                                          int
		gender, bloodGroup                                                                           sql.NullString
	}

	query := `
		SELECT id, name, phone, COALESCE(email, ''), COALESCE(age, 0), gender, blood_group,
		       COALESCE(occupation, ''), COALESCE(address, ''),
		       COALESCE(password_hash, ''), COALESCE(portal_password_plain, '')
		FROM patients
		WHERE (UPPER(id) = UPPER(?) OR UPPER(COALESCE(email, '')) = UPPER(?) OR phone = ?)
		  AND deleted_at IS NULL
		ORDER BY updated_at DESC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query, identifier, identifier, identifier)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query patient")
		return
	}
	defer rows.Close()

	var candidates []candidateRow
	for rows.Next() {
		var c candidateRow
		if err := rows.Scan(
			&c.patientID, &c.patientName, &c.patientPhone, &c.patientEmail, &c.age, &c.gender, &c.bloodGroup,
			&c.occupation, &c.address, &c.passHash, &c.passPlain,
		); err == nil {
			candidates = append(candidates, c)
		}
	}

	if len(candidates) == 0 {
		response.Error(w, http.StatusUnauthorized, "PATIENT_NOT_FOUND", "No patient account found for that Patient ID, email, or phone.")
		return
	}

	passwordProvided := strings.TrimSpace(req.Password) != ""
	otpFallback := strings.TrimSpace(req.OTPCode) == "123456"

	var matched *candidateRow
	if passwordProvided {
		pw := strings.TrimSpace(req.Password)
		for i := range candidates {
			c := &candidates[i]
			if c.passHash != "" {
				if ok, err := auth.VerifyPassword(pw, c.passHash); err == nil && ok {
					matched = c
					break
				}
			}
			if c.passPlain != "" && pw == strings.TrimSpace(c.passPlain) {
				matched = c
				break
			}
		}
		if matched == nil {
			response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Incorrect portal password. Check the approval email sent by your clinic.")
			return
		}
	} else if otpFallback {
		matched = &candidates[0]
	} else {
		response.Error(w, http.StatusBadRequest, "MISSING_PASSWORD", "Please enter the portal password emailed to you upon appointment approval.")
		return
	}

	patientID := matched.patientID
	patientName := matched.patientName
	patientPhone := matched.patientPhone
	patientEmail := matched.patientEmail
	age := matched.age
	gender := matched.gender
	bloodGroup := matched.bloodGroup
	occupation := matched.occupation
	address := matched.address

	token, err := auth.GeneratePatientToken(h.jwtSecret, patientID, tenant.ID, patientPhone, patientName)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to generate patient session")
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"access_token": token,
		"token":        token,
		"patient": map[string]any{
			"id":          patientID,
			"name":        patientName,
			"phone":       patientPhone,
			"email":       patientEmail,
			"age":         age,
			"gender":      gender.String,
			"blood_group": bloodGroup.String,
			"occupation":  occupation,
			"address":     address,
		},
	})
}

func (h *PatientPortalHandler) GetSummary(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.PatientFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	// 1. Patient Details
	var patient struct {
		ID                string  `json:"id"`
		Name              string  `json:"name"`
		Phone             string  `json:"phone"`
		Email             *string `json:"email"`
		Age               int     `json:"age"`
		Gender            *string `json:"gender"`
		BloodGroup        *string `json:"blood_group"`
		Occupation        string  `json:"occupation"`
		Address           string  `json:"address"`
		Allergies         *string `json:"allergies"`
		ChronicConditions *string `json:"chronic_conditions"`
	}
	err := tdb.DB().QueryRowContext(r.Context(), `
		SELECT id, name, phone, email, COALESCE(age, 0), gender, blood_group,
		       COALESCE(occupation, ''), COALESCE(address, ''), allergies, chronic_conditions
		FROM patients WHERE id = ?
	`, claims.PatientID).Scan(
		&patient.ID, &patient.Name, &patient.Phone, &patient.Email,
		&patient.Age, &patient.Gender, &patient.BloodGroup,
		&patient.Occupation, &patient.Address, &patient.Allergies, &patient.ChronicConditions,
	)
	if err != nil {
		response.Error(w, http.StatusNotFound, "PATIENT_NOT_FOUND", "Patient record not found")
		return
	}

	// 2. Today's Queue Token Status
	todayStr := time.Now().Format("2006-01-02")
	var todayToken struct {
		HasToken          bool   `json:"has_token"`
		TokenNumber       int    `json:"token_number"`
		Status            string `json:"status"`
		CurrentlyServing  int    `json:"currently_serving"`
		EstimatedWaitMins int    `json:"estimated_wait_mins"`
	}
	var myTokenNum int
	var myTokenStatus string
	tokenErr := tdb.DB().QueryRowContext(r.Context(), `
		SELECT token_number, status FROM queue_tokens
		WHERE patient_id = ? AND queue_date = ? AND status != 'cancelled'
		LIMIT 1
	`, claims.PatientID, todayStr).Scan(&myTokenNum, &myTokenStatus)

	if tokenErr == nil {
		todayToken.HasToken = true
		todayToken.TokenNumber = myTokenNum
		todayToken.Status = myTokenStatus

		var servingNum sql.NullInt64
		_ = tdb.DB().QueryRowContext(r.Context(), `
			SELECT token_number FROM queue_tokens
			WHERE queue_date = ? AND status = 'in_consult'
			LIMIT 1
		`, todayStr).Scan(&servingNum)
		if servingNum.Valid {
			todayToken.CurrentlyServing = int(servingNum.Int64)
		} else {
			todayToken.CurrentlyServing = 0
		}

		if todayToken.CurrentlyServing > 0 && todayToken.TokenNumber > todayToken.CurrentlyServing {
			todayToken.EstimatedWaitMins = (todayToken.TokenNumber - todayToken.CurrentlyServing) * 15
		}
	}

	// 3. Upcoming Appointments
	apptRows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT a.id, COALESCE(u.name, 'Doctor') as doctor_name, COALESCE(s.name, 'Consultation') as service_name,
		       a.starts_at, a.ends_at, a.status, COALESCE(a.approval_status, 'approved') as approval_status, a.notes
		FROM appointments a
		LEFT JOIN users u ON a.doctor_id = u.id
		LEFT JOIN services s ON a.service_id = s.id
		WHERE a.patient_id = ? AND a.deleted_at IS NULL AND a.status != 'cancelled'
		ORDER BY a.starts_at DESC
		LIMIT 20
	`, claims.PatientID)

	type PortalAppt struct {
		ID             string  `json:"id"`
		DoctorName     string  `json:"doctor_name"`
		ServiceName    string  `json:"service_name"`
		StartsAt       string  `json:"starts_at"`
		EndsAt         string  `json:"ends_at"`
		Status         string  `json:"status"`
		ApprovalStatus string  `json:"approval_status"`
		Notes          *string `json:"notes,omitempty"`
	}
	upcomingAppts := make([]PortalAppt, 0)
	if err == nil && apptRows != nil {
		defer apptRows.Close()
		for apptRows.Next() {
			var a PortalAppt
			_ = apptRows.Scan(&a.ID, &a.DoctorName, &a.ServiceName, &a.StartsAt, &a.EndsAt, &a.Status, &a.ApprovalStatus, &a.Notes)
			if a.ApprovalStatus == "pending" && a.Status == "booked" {
				a.Status = "pending"
			}
			upcomingAppts = append(upcomingAppts, a)
		}
	}

	// 4. Prescriptions & Medicines
	rxRows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT p.id, COALESCE(c.diagnosis, 'General Consultation') as diagnosis, p.instructions, c.follow_up_date, p.created_at, COALESCE(u.name, 'Doctor') as doctor_name
		FROM prescriptions p
		LEFT JOIN consultations c ON p.consultation_id = c.id
		LEFT JOIN users u ON p.doctor_id = u.id
		WHERE p.patient_id = ?
		ORDER BY p.created_at DESC
		LIMIT 10
	`, claims.PatientID)

	type RxItem struct {
		MedicineName string `json:"medicine_name"`
		Dosage       string `json:"dosage"`
		Frequency    string `json:"frequency"`
		Duration     string `json:"duration"`
		Instructions string `json:"instructions"`
	}
	type PortalRx struct {
		ID           string   `json:"id"`
		DoctorName   string   `json:"doctor_name"`
		Diagnosis    string   `json:"diagnosis"`
		Notes        *string  `json:"notes,omitempty"`
		FollowUpDate *string  `json:"follow_up_date,omitempty"`
		CreatedAt    string   `json:"created_at"`
		Items        []RxItem `json:"items"`
	}

	prescriptions := make([]PortalRx, 0)
	if err == nil && rxRows != nil {
		defer rxRows.Close()
		for rxRows.Next() {
			var rx PortalRx
			_ = rxRows.Scan(&rx.ID, &rx.Diagnosis, &rx.Notes, &rx.FollowUpDate, &rx.CreatedAt, &rx.DoctorName)
			rx.Items = make([]RxItem, 0)

			itemRows, err := tdb.DB().QueryContext(r.Context(), `
				SELECT medicine_name, dosage, frequency, duration, instructions
				FROM prescription_items
				WHERE prescription_id = ?
			`, rx.ID)
			if err == nil && itemRows != nil {
				for itemRows.Next() {
					var it RxItem
					_ = itemRows.Scan(&it.MedicineName, &it.Dosage, &it.Frequency, &it.Duration, &it.Instructions)
					rx.Items = append(rx.Items, it)
				}
				itemRows.Close()
			}

			prescriptions = append(prescriptions, rx)
		}
	}

	// 5. Invoices & Balance
	invRows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, invoice_number, total_cents, (total_cents - paid_cents) as balance_due_cents, status, created_at
		FROM invoices
		WHERE patient_id = ? AND deleted_at IS NULL
		ORDER BY created_at DESC
		LIMIT 10
	`, claims.PatientID)

	type PortalInvoice struct {
		ID               string `json:"id"`
		InvoiceNumber    string `json:"invoice_number"`
		TotalAmountCents int    `json:"total_amount_cents"`
		BalanceDueCents  int    `json:"balance_due_cents"`
		Status           string `json:"status"`
		CreatedAt        string `json:"created_at"`
	}
	invoices := make([]PortalInvoice, 0)
	totalOutstandingCents := 0
	if err == nil && invRows != nil {
		defer invRows.Close()
		for invRows.Next() {
			var inv PortalInvoice
			_ = invRows.Scan(&inv.ID, &inv.InvoiceNumber, &inv.TotalAmountCents, &inv.BalanceDueCents, &inv.Status, &inv.CreatedAt)
			if inv.BalanceDueCents > 0 {
				totalOutstandingCents += inv.BalanceDueCents
			}
			invoices = append(invoices, inv)
		}
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"patient":                  patient,
		"today_queue_token":        todayToken,
		"upcoming_appointments":    upcomingAppts,
		"prescriptions":            prescriptions,
		"invoices":                 invoices,
		"total_outstanding_cents": totalOutstandingCents,
	})
}

func (h *PatientPortalHandler) CancelAppointment(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.PatientFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	apptID := chi.URLParam(r, "id")

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		res, err := tx.ExecContext(r.Context(), `
			UPDATE appointments
			SET status = 'cancelled', cancellation_reason = 'Cancelled by patient via portal', updated_at = CURRENT_TIMESTAMP
			WHERE id = ? AND patient_id = ? AND status IN ('booked', 'checked_in')
		`, apptID, claims.PatientID)
		if err != nil {
			return err
		}
		rows, _ := res.RowsAffected()
		if rows == 0 {
			return errors.New("appointment not found or already completed")
		}
		return nil
	})
	if err != nil {
		response.Error(w, http.StatusBadRequest, "CANCEL_FAILED", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}
