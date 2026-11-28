package handler

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"os"
	"strings"

	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type SettingsHandler struct{}

func NewSettingsHandler() *SettingsHandler {
	return &SettingsHandler{}
}

type PortalFeatures struct {
	ShowAppointments  bool `json:"show_appointments"`
	ShowPrescriptions bool `json:"show_prescriptions"`
	ShowBilling       bool `json:"show_billing"`
	ShowQueueToken    bool `json:"show_queue_token"`
	ShowPublicBooking bool `json:"show_public_booking"`
	PortalAllowCancel bool `json:"portal_allow_cancel"`
}

func defaultPortalFeatures() PortalFeatures {
	return PortalFeatures{
		ShowAppointments:  true,
		ShowPrescriptions: true,
		ShowBilling:       true,
		ShowQueueToken:    true,
		ShowPublicBooking: true,
		PortalAllowCancel: true,
	}
}

func parsePortalFeatures(raw string) PortalFeatures {
	pf := defaultPortalFeatures()
	if strings.TrimSpace(raw) != "" && strings.TrimSpace(raw) != "{}" {
		_ = json.Unmarshal([]byte(raw), &pf)
	}
	return pf
}

type ClinicSettingsDTO struct {
	ClinicName           string         `json:"clinic_name"`
	DoctorName           string         `json:"doctor_name"`
	Qualification        string         `json:"qualification"`
	RegistrationNo       string         `json:"registration_no"`
	Phone                string         `json:"phone"`
	Email                string         `json:"email"`
	Address              string         `json:"address"`
	ConsultationFeeCents int            `json:"consultation_fee_cents"`
	FollowupFeeCents     int            `json:"followup_fee_cents"`
	SlotDurationMins     int            `json:"slot_duration_mins"`
	RxHeaderNote         string         `json:"rx_header_note"`
	RxFooterNote         string         `json:"rx_footer_note"`
	LogoURL              string         `json:"logo_url"`
	BrandColor           string         `json:"brand_color"`
	Tagline              string         `json:"tagline"`
	PortalFeatures       PortalFeatures `json:"portal_features"`
	BrevoAPIKey          string         `json:"brevo_api_key,omitempty"`
	BrevoAPIKeyHint      string         `json:"brevo_api_key_hint"`
	BrevoSenderEmail     string         `json:"brevo_sender_email"`
	BrevoConfigured      bool           `json:"brevo_configured"`
	UpdatedAt            string         `json:"updated_at"`
}

func maskKey(raw string) string {
	k := strings.TrimSpace(raw)
	if k == "" {
		return ""
	}
	if len(k) <= 8 {
		return "****"
	}
	return k[:6] + "****" + k[len(k)-4:]
}

func (h *SettingsHandler) Get(w http.ResponseWriter, r *http.Request) {
	tenantObj, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var s ClinicSettingsDTO
	var storedBrevoKey, featuresRaw string
	err := tdb.DB().QueryRowContext(r.Context(), `
		SELECT COALESCE(clinic_name, ''), COALESCE(doctor_name, ''), COALESCE(qualification, ''),
		       COALESCE(registration_no, ''), COALESCE(phone, ''), COALESCE(email, ''),
		       COALESCE(address, ''), COALESCE(consultation_fee_cents, 50000), COALESCE(followup_fee_cents, 30000),
		       COALESCE(slot_duration_mins, 20), COALESCE(rx_header_note, ''), COALESCE(rx_footer_note, ''),
		       COALESCE(logo_url, ''), COALESCE(brand_color, '#ff4f00'), COALESCE(tagline, ''),
		       COALESCE(portal_features_json, '{}'),
		       COALESCE(brevo_api_key, ''), COALESCE(brevo_sender_email, ''),
		       COALESCE(updated_at, '')
		FROM clinic_settings WHERE id = 1
	`).Scan(
		&s.ClinicName, &s.DoctorName, &s.Qualification, &s.RegistrationNo,
		&s.Phone, &s.Email, &s.Address,
		&s.ConsultationFeeCents, &s.FollowupFeeCents, &s.SlotDurationMins,
		&s.RxHeaderNote, &s.RxFooterNote,
		&s.LogoURL, &s.BrandColor, &s.Tagline, &featuresRaw,
		&storedBrevoKey, &s.BrevoSenderEmail,
		&s.UpdatedAt,
	)
	s.PortalFeatures = parsePortalFeatures(featuresRaw)
	if strings.TrimSpace(s.BrandColor) == "" {
		s.BrandColor = "#ff4f00"
	}
	if err != nil && err != sql.ErrNoRows {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to read clinic settings")
		return
	}

	if strings.TrimSpace(s.ClinicName) == "" && tenantObj != nil {
		s.ClinicName = tenantObj.Name
	}

	if strings.TrimSpace(s.DoctorName) == "" || strings.TrimSpace(s.Email) == "" {
		var uName, uEmail string
		_ = tdb.DB().QueryRowContext(r.Context(), `
			SELECT name, email FROM users
			ORDER BY CASE WHEN role = 'doctor' THEN 0 WHEN role = 'owner' THEN 1 ELSE 2 END
			LIMIT 1
		`).Scan(&uName, &uEmail)
		if strings.TrimSpace(s.DoctorName) == "" {
			s.DoctorName = uName
		}
		if strings.TrimSpace(s.Email) == "" {
			s.Email = uEmail
		}
	}

	if s.SlotDurationMins <= 0 {
		s.SlotDurationMins = 20
	}

	effectiveKey := strings.TrimSpace(storedBrevoKey)
	if effectiveKey == "" {
		effectiveKey = strings.TrimSpace(os.Getenv("BREVO_API_KEY"))
	}
	if strings.TrimSpace(s.BrevoSenderEmail) == "" {
		s.BrevoSenderEmail = strings.TrimSpace(os.Getenv("BREVO_SENDER_EMAIL"))
	}
	s.BrevoConfigured = effectiveKey != "" && strings.TrimSpace(s.BrevoSenderEmail) != ""
	s.BrevoAPIKeyHint = maskKey(storedBrevoKey)

	response.JSON(w, http.StatusOK, s)
}

func (h *SettingsHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req ClinicSettingsDTO
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	if req.SlotDurationMins <= 0 {
		req.SlotDurationMins = 20
	}

	var existingBrevoKey string
	_ = tdb.DB().QueryRowContext(r.Context(), `SELECT COALESCE(brevo_api_key, '') FROM clinic_settings WHERE id = 1`).Scan(&existingBrevoKey)

	nextBrevoKey := strings.TrimSpace(req.BrevoAPIKey)
	if nextBrevoKey == "" {
		nextBrevoKey = existingBrevoKey
	}

	if strings.TrimSpace(req.BrandColor) == "" {
		req.BrandColor = "#ff4f00"
	}
	featuresBytes, _ := json.Marshal(req.PortalFeatures)
	featuresJSON := string(featuresBytes)

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		_, err := tx.ExecContext(r.Context(), `
			INSERT INTO clinic_settings (
				id, clinic_name, doctor_name, qualification, registration_no,
				phone, email, address, consultation_fee_cents, followup_fee_cents,
				slot_duration_mins, rx_header_note, rx_footer_note,
				logo_url, brand_color, tagline, portal_features_json,
				brevo_api_key, brevo_sender_email, updated_at
			)
			VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
			ON CONFLICT(id) DO UPDATE SET
				clinic_name = excluded.clinic_name,
				doctor_name = excluded.doctor_name,
				qualification = excluded.qualification,
				registration_no = excluded.registration_no,
				phone = excluded.phone,
				email = excluded.email,
				address = excluded.address,
				consultation_fee_cents = excluded.consultation_fee_cents,
				followup_fee_cents = excluded.followup_fee_cents,
				slot_duration_mins = excluded.slot_duration_mins,
				rx_header_note = excluded.rx_header_note,
				rx_footer_note = excluded.rx_footer_note,
				logo_url = excluded.logo_url,
				brand_color = excluded.brand_color,
				tagline = excluded.tagline,
				portal_features_json = excluded.portal_features_json,
				brevo_api_key = excluded.brevo_api_key,
				brevo_sender_email = excluded.brevo_sender_email,
				updated_at = CURRENT_TIMESTAMP
		`,
			strings.TrimSpace(req.ClinicName),
			strings.TrimSpace(req.DoctorName),
			strings.TrimSpace(req.Qualification),
			strings.TrimSpace(req.RegistrationNo),
			strings.TrimSpace(req.Phone),
			strings.TrimSpace(req.Email),
			strings.TrimSpace(req.Address),
			req.ConsultationFeeCents,
			req.FollowupFeeCents,
			req.SlotDurationMins,
			strings.TrimSpace(req.RxHeaderNote),
			strings.TrimSpace(req.RxFooterNote),
			strings.TrimSpace(req.LogoURL),
			strings.TrimSpace(req.BrandColor),
			strings.TrimSpace(req.Tagline),
			featuresJSON,
			nextBrevoKey,
			strings.TrimSpace(req.BrevoSenderEmail),
		)
		if err != nil {
			return err
		}

		if strings.TrimSpace(req.DoctorName) != "" && claims != nil {
			_, _ = tx.ExecContext(r.Context(), `UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, strings.TrimSpace(req.DoctorName), claims.UserID)
		}

		userID := "system"
		if claims != nil {
			userID = claims.UserID
		}
		return audit.Record(r.Context(), tx, audit.FromRequest(r, userID, "UPDATE", "clinic_settings", "1", "Updated clinic settings"))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save clinic settings: "+err.Error())
		return
	}

	h.Get(w, r)
}

func (h *SettingsHandler) SendTestEmail(w http.ResponseWriter, r *http.Request) {
	tenantObj, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req struct {
		ToEmail          string `json:"to_email"`
		BrevoAPIKey      string `json:"brevo_api_key"`
		BrevoSenderEmail string `json:"brevo_sender_email"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}
	req.ToEmail = strings.TrimSpace(req.ToEmail)
	if req.ToEmail == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_EMAIL", "Recipient email address is required")
		return
	}

	var storedKey, storedSender, clinicName, doctorName string
	_ = tdb.DB().QueryRowContext(r.Context(), `
		SELECT COALESCE(brevo_api_key, ''), COALESCE(brevo_sender_email, ''),
		       COALESCE(clinic_name, ''), COALESCE(doctor_name, '')
		FROM clinic_settings WHERE id = 1
	`).Scan(&storedKey, &storedSender, &clinicName, &doctorName)

	if clinicName == "" && tenantObj != nil {
		clinicName = tenantObj.Name
	}
	if clinicName == "" {
		clinicName = "DocEntry Clinic"
	}
	if doctorName == "" {
		doctorName = "Clinic Physician"
	}

	apiKey := strings.TrimSpace(req.BrevoAPIKey)
	if apiKey == "" {
		apiKey = storedKey
	}
	senderEmail := strings.TrimSpace(req.BrevoSenderEmail)
	if senderEmail == "" {
		senderEmail = storedSender
	}

	portalURL := strings.TrimRight(r.Header.Get("Origin"), "/")
	if portalURL != "" {
		portalURL += "/portal/login"
	}

	ok, note := sendAndLogApprovalEmail(r.Context(), tdb, approvalEmailData{
		ToEmail:          req.ToEmail,
		ClinicName:       clinicName,
		DoctorName:       doctorName,
		PatientID:        "TEST-PREVIEW",
		PatientName:      "Test Patient",
		StartsAt:         "Tomorrow 10:00 AM",
		PortalURL:        portalURL,
		PortalPassword:   "Not an active login (test email only)",
		BrevoAPIKey:      apiKey,
		BrevoSenderEmail: senderEmail,
	}, "test_email", "")

	if !ok {
		response.Error(w, http.StatusBadRequest, "EMAIL_FAILED", note)
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"success": true,
		"message": "Test email dispatched (" + note + ")",
	})
}

type EmailLogItem struct {
	ID             string `json:"id"`
	RecipientEmail string `json:"recipient_email"`
	RecipientName  string `json:"recipient_name"`
	Subject        string `json:"subject"`
	EmailType      string `json:"email_type"`
	Status         string `json:"status"`
	Provider       string `json:"provider"`
	ErrorMessage   string `json:"error_message"`
	PatientID      string `json:"patient_id"`
	AppointmentID  string `json:"appointment_id"`
	CreatedAt      string `json:"created_at"`
}

func (h *SettingsHandler) ListEmails(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, recipient_email, COALESCE(recipient_name, ''), subject, email_type,
		       status, COALESCE(provider, ''), COALESCE(error_message, ''),
		       COALESCE(patient_id, ''), COALESCE(appointment_id, ''), created_at
		FROM email_logs
		ORDER BY created_at DESC
		LIMIT 200
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list email logs")
		return
	}
	defer rows.Close()

	items := make([]EmailLogItem, 0)
	for rows.Next() {
		var item EmailLogItem
		if err := rows.Scan(
			&item.ID, &item.RecipientEmail, &item.RecipientName, &item.Subject, &item.EmailType,
			&item.Status, &item.Provider, &item.ErrorMessage,
			&item.PatientID, &item.AppointmentID, &item.CreatedAt,
		); err != nil {
			continue
		}
		items = append(items, item)
	}
	response.JSON(w, http.StatusOK, items)
}
