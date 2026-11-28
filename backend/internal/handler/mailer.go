package handler

import (
	"bytes"
	"context"
	"crypto/rand"
	"database/sql"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/smtp"
	"net/url"
	"os"
	"strings"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

func generatePortalPassword(clinicName, clinicSlug string) string {
	prefix := clinicPrefix(clinicName, clinicSlug)
	var b [4]byte
	_, _ = rand.Read(b[:])
	num := int(binary.BigEndian.Uint32(b[:])%9000) + 1000
	return fmt.Sprintf("%s@%d", prefix, num)
}

func generateNameMatchedPassword(patientName, patientID string) string {
	var firstWord strings.Builder
	for _, r := range strings.TrimSpace(patientName) {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') {
			firstWord.WriteRune(r)
		} else if firstWord.Len() > 0 {
			break
		}
	}
	namePart := firstWord.String()
	if namePart == "" {
		namePart = "Patient"
	} else {
		namePart = strings.ToUpper(namePart[:1]) + strings.ToLower(namePart[1:])
	}

	var digits strings.Builder
	for _, r := range patientID {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	numPart := digits.String()
	if numPart == "" {
		numPart = "101"
	}
	return fmt.Sprintf("%s@%s", namePart, numPart)
}

type approvalEmailData struct {
	ToEmail          string
	ClinicName       string
	DoctorName       string
	PatientID        string
	PatientName      string
	StartsAt         string
	PortalURL        string
	PortalPassword   string
	BrevoAPIKey      string
	BrevoSenderEmail string
}

func buildApprovalMessage(d approvalEmailData) (subject string, body string) {
	subject = fmt.Sprintf("[%s] Appointment Confirmed — Patient ID %s", d.ClinicName, d.PatientID)
	portalLine := ""
	if d.PortalURL != "" {
		portalLine = fmt.Sprintf("Patient Portal: %s\n", d.PortalURL)
	}
	body = fmt.Sprintf(
		"Hello %s,\n\n"+
			"Your appointment at %s has been approved and confirmed.\n\n"+
			"Appointment Details:\n"+
			"- Patient ID: %s\n"+
			"- Doctor: %s\n"+
			"- Date & Time: %s\n\n"+
			"Patient Portal Access:\n"+
			"%s"+
			"- Login ID / Email: %s (or %s)\n"+
			"- Portal Password: %s\n\n"+
			"You can sign in to the Patient Portal anytime to view your upcoming appointments, prescriptions, and bills.\n\n"+
			"Regards,\n%s",
		d.PatientName,
		d.ClinicName,
		d.PatientID,
		d.DoctorName,
		d.StartsAt,
		portalLine,
		d.PatientID,
		d.ToEmail,
		d.PortalPassword,
		d.ClinicName,
	)
	return subject, body
}

func buildApprovalHTML(d approvalEmailData) string {
	btnHTML := ""
	if d.PortalURL != "" {
		safeURL := html.EscapeString(d.PortalURL)
		btnHTML = fmt.Sprintf(
			`<p style="margin:24px 0;"><a href="%s" style="background:#ff4f00;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block;">Open Patient Portal</a></p>`,
			safeURL,
		)
	}
	return fmt.Sprintf(`<!DOCTYPE html>
<html>
<body style="font-family:Inter,Arial,sans-serif;background:#f8f4f0;color:#201515;padding:24px;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e9e4dc;border-radius:12px;padding:28px;">
    <p style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#ff4f00;font-weight:700;margin:0 0 8px;">%s</p>
    <h2 style="margin:0 0 12px;font-size:20px;">Appointment Approved &amp; Confirmed</h2>
    <p style="font-size:14px;line-height:1.5;margin:0 0 18px;">Hello <strong>%s</strong>, your appointment request has been approved.</p>
    <div style="background:#f8f4f0;border:1px solid #e9e4dc;border-radius:10px;padding:16px;margin-bottom:18px;font-size:13px;line-height:1.7;">
      <div><strong>Doctor:</strong> %s</div>
      <div><strong>Date &amp; Time:</strong> %s</div>
      <div><strong>Assigned Patient ID:</strong> <span style="font-family:monospace;font-weight:700;color:#ff4f00;">%s</span></div>
    </div>
    <div style="background:#fdfbf7;border:1px solid #e9e4dc;border-radius:10px;padding:16px;font-size:13px;line-height:1.7;">
      <div style="font-weight:700;margin-bottom:6px;">Your Patient Portal Login Details</div>
      <div><strong>Patient ID or Email:</strong> <span style="font-family:monospace;">%s</span> or <span style="font-family:monospace;">%s</span></div>
      <div><strong>Portal Password:</strong> <span style="font-family:monospace;font-weight:700;">%s</span></div>
    </div>
    %s
    <p style="font-size:12px;color:#605d52;margin-top:20px;">Keep your Patient ID handy for future appointments and billing.</p>
  </div>
</body>
</html>`,
		html.EscapeString(d.ClinicName),
		html.EscapeString(d.PatientName),
		html.EscapeString(d.DoctorName),
		html.EscapeString(d.StartsAt),
		html.EscapeString(d.PatientID),
		html.EscapeString(d.PatientID),
		html.EscapeString(d.ToEmail),
		html.EscapeString(d.PortalPassword),
		btnHTML,
	)
}

func buildMailtoURL(toEmail, subject, body string) string {
	if strings.TrimSpace(toEmail) == "" {
		return ""
	}
	return "mailto:" + url.PathEscape(strings.TrimSpace(toEmail)) +
		"?subject=" + url.QueryEscape(subject) +
		"&body=" + url.QueryEscape(body)
}

func buildWhatsAppNotificationURL(phone, message string) string {
	var digits strings.Builder
	for _, r := range phone {
		if r >= '0' && r <= '9' {
			digits.WriteRune(r)
		}
	}
	if digits.Len() == 0 {
		return ""
	}
	return "https://wa.me/" + digits.String() + "?text=" + url.QueryEscape(message)
}

func sendBrevoEmail(apiKey, senderName, senderEmail, toEmail, toName, subject, textBody, htmlBody string) error {
	payload := map[string]any{
		"sender": map[string]string{
			"name":  senderName,
			"email": senderEmail,
		},
		"to": []map[string]string{
			{
				"email": toEmail,
				"name":  toName,
			},
		},
		"subject":     subject,
		"textContent": textBody,
		"htmlContent": htmlBody,
	}

	raw, err := json.Marshal(payload)
	if err != nil {
		return err
	}

	req, err := http.NewRequest(http.MethodPost, "https://api.brevo.com/v3/smtp/email", bytes.NewReader(raw))
	if err != nil {
		return err
	}
	req.Header.Set("accept", "application/json")
	req.Header.Set("content-type", "application/json")
	req.Header.Set("api-key", apiKey)

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 512))
		return fmt.Errorf("brevo API error (%d): %s", resp.StatusCode, strings.TrimSpace(string(errBody)))
	}
	return nil
}

func sendApprovalEmail(d approvalEmailData) (bool, string) {
	toEmail := strings.TrimSpace(d.ToEmail)
	if toEmail == "" {
		return false, "no patient email on file"
	}

	subject, textBody := buildApprovalMessage(d)
	htmlBody := buildApprovalHTML(d)

	// 1. Prefer Brevo HTTP v3 Transactional Email API
	brevoKey := strings.TrimSpace(d.BrevoAPIKey)
	if brevoKey == "" {
		brevoKey = strings.TrimSpace(os.Getenv("BREVO_API_KEY"))
	}
	brevoSender := strings.TrimSpace(d.BrevoSenderEmail)
	if brevoSender == "" {
		brevoSender = strings.TrimSpace(os.Getenv("BREVO_SENDER_EMAIL"))
	}
	if brevoSender == "" {
		brevoSender = strings.TrimSpace(os.Getenv("SMTP_FROM"))
	}

	if brevoKey != "" && brevoSender != "" {
		senderName := strings.TrimSpace(d.ClinicName)
		if senderName == "" {
			senderName = "DocEntry Clinic"
		}
		toName := strings.TrimSpace(d.PatientName)
		if toName == "" {
			toName = toEmail
		}
		if err := sendBrevoEmail(brevoKey, senderName, brevoSender, toEmail, toName, subject, textBody, htmlBody); err != nil {
			return false, err.Error()
		}
		return true, "sent via Brevo"
	}

	// 2. Fallback to SMTP if configured
	smtpHost := strings.TrimSpace(os.Getenv("SMTP_HOST"))
	smtpPort := strings.TrimSpace(os.Getenv("SMTP_PORT"))
	smtpUser := strings.TrimSpace(os.Getenv("SMTP_USER"))
	smtpPass := os.Getenv("SMTP_PASS")
	smtpFrom := strings.TrimSpace(os.Getenv("SMTP_FROM"))
	if smtpPort == "" {
		smtpPort = "587"
	}
	if smtpFrom == "" {
		smtpFrom = smtpUser
	}

	if smtpHost == "" || smtpFrom == "" {
		return false, "Brevo or SMTP not configured (add Brevo API key & sender email in Settings)"
	}

	msg := fmt.Sprintf("From: %s\r\nTo: %s\r\nSubject: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=\"utf-8\"\r\n\r\n%s",
		smtpFrom, toEmail, subject, textBody,
	)

	var auth smtp.Auth
	if smtpUser != "" && smtpPass != "" {
		auth = smtp.PlainAuth("", smtpUser, smtpPass, smtpHost)
	}

	addr := smtpHost + ":" + smtpPort
	if err := smtp.SendMail(addr, auth, smtpFrom, []string{toEmail}, []byte(msg)); err != nil {
		return false, err.Error()
	}
	return true, "sent via SMTP"
}

func recordEmailLog(ctx context.Context, tdb *tenant.TenantDB, recipientEmail, recipientName, subject, emailType string, ok bool, note, patientID, appointmentID string) {
	if tdb == nil || strings.TrimSpace(recipientEmail) == "" {
		return
	}
	status := "sent"
	errMsg := ""
	provider := "brevo"
	if strings.Contains(strings.ToLower(note), "smtp") {
		provider = "smtp"
	}
	if !ok {
		status = "failed"
		errMsg = note
		if !strings.Contains(strings.ToLower(note), "brevo") && !strings.Contains(strings.ToLower(note), "smtp") {
			provider = "none"
		}
	}
	logID := genRandomID("eml")
	_ = tdb.Write(ctx, func(db *sql.DB) error {
		_, err := db.ExecContext(ctx, `
			INSERT INTO email_logs (id, recipient_email, recipient_name, subject, email_type, status, provider, error_message, patient_id, appointment_id)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, logID, strings.TrimSpace(recipientEmail), strings.TrimSpace(recipientName), subject, emailType, status, provider, errMsg, patientID, appointmentID)
		return err
	})
}

func sendAndLogApprovalEmail(ctx context.Context, tdb *tenant.TenantDB, d approvalEmailData, emailType, appointmentID string) (bool, string) {
	ok, note := sendApprovalEmail(d)
	subject, _ := buildApprovalMessage(d)
	recordEmailLog(ctx, tdb, d.ToEmail, d.PatientName, subject, emailType, ok, note, d.PatientID, appointmentID)
	return ok, note
}

func sendOwnerWelcomeEmail(toEmail, ownerName, clinicName, clinicID, publishableKey, tempPassword, apiURL, frontendURL, brevoKey, brevoSender string) (bool, string) {
	toEmail = strings.TrimSpace(toEmail)
	if toEmail == "" {
		return false, "no owner email provided"
	}
	if strings.TrimSpace(brevoKey) == "" {
		brevoKey = strings.TrimSpace(os.Getenv("BREVO_API_KEY"))
	}
	if strings.TrimSpace(brevoSender) == "" {
		brevoSender = strings.TrimSpace(os.Getenv("BREVO_SENDER_EMAIL"))
	}
	if strings.TrimSpace(brevoSender) == "" {
		brevoSender = strings.TrimSpace(os.Getenv("SMTP_FROM"))
	}
	if brevoKey == "" || brevoSender == "" {
		return false, "Brevo not configured on server (BREVO_API_KEY / BREVO_SENDER_EMAIL)"
	}

	subject := fmt.Sprintf("[%s] Your Clinic Workspace & Owner Credentials", clinicName)
	loginLine := ""
	if strings.TrimSpace(frontendURL) != "" {
		loginLine = fmt.Sprintf("Login URL: %s/login\n", strings.TrimRight(frontendURL, "/"))
	}
	textBody := fmt.Sprintf(
		"Hello %s,\n\n"+
			"Your clinic workspace for %s has been provisioned on DocEntry.\n\n"+
			"Owner Login Credentials:\n"+
			"%s"+
			"- Email: %s\n"+
			"- Temporary Master Password: %s\n\n"+
			"Clinic Identifiers:\n"+
			"- Clinic ID: %s\n"+
			"- Publishable Key: %s\n"+
			"- API URL: %s\n\n"+
			"Please sign in and change your password in Settings.\n",
		ownerName, clinicName, loginLine, toEmail, tempPassword, clinicID, publishableKey, apiURL,
	)

	btnHTML := ""
	if strings.TrimSpace(frontendURL) != "" {
		safeLogin := html.EscapeString(strings.TrimRight(frontendURL, "/") + "/login")
		btnHTML = fmt.Sprintf(`<p style="margin:22px 0;"><a href="%s" style="background:#ff4f00;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:10px;font-weight:600;display:inline-block;">Sign In to Clinic Workspace</a></p>`, safeLogin)
	}

	htmlBody := fmt.Sprintf(`<!DOCTYPE html>
<html>
<body style="font-family:Inter,Arial,sans-serif;background:#f8f4f0;color:#201515;padding:24px;margin:0;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e9e4dc;border-radius:12px;padding:28px;">
    <p style="font-size:12px;text-transform:uppercase;letter-spacing:1px;color:#ff4f00;font-weight:700;margin:0 0 8px;">DocEntry Workspace Provisioned</p>
    <h2 style="margin:0 0 12px;font-size:20px;">Welcome, %s</h2>
    <p style="font-size:14px;line-height:1.5;margin:0 0 18px;">Your practice workspace for <strong>%s</strong> is ready.</p>
    <div style="background:#f8f4f0;border:1px solid #e9e4dc;border-radius:10px;padding:16px;margin-bottom:18px;font-size:13px;line-height:1.7;">
      <div style="font-weight:700;margin-bottom:6px;">Owner Account Credentials</div>
      <div><strong>Email:</strong> <span style="font-family:monospace;">%s</span></div>
      <div><strong>Temporary Master Password:</strong> <span style="font-family:monospace;font-weight:700;color:#ff4f00;">%s</span></div>
    </div>
    <div style="background:#fdfbf7;border:1px solid #e9e4dc;border-radius:10px;padding:16px;font-size:12px;line-height:1.7;">
      <div><strong>Clinic ID:</strong> <span style="font-family:monospace;">%s</span></div>
      <div><strong>API URL:</strong> <span style="font-family:monospace;">%s</span></div>
    </div>
    %s
  </div>
</body>
</html>`,
		html.EscapeString(ownerName),
		html.EscapeString(clinicName),
		html.EscapeString(toEmail),
		html.EscapeString(tempPassword),
		html.EscapeString(clinicID),
		html.EscapeString(apiURL),
		btnHTML,
	)

	if err := sendBrevoEmail(brevoKey, "DocEntry Platform", brevoSender, toEmail, ownerName, subject, textBody, htmlBody); err != nil {
		return false, err.Error()
	}
	return true, "sent via Brevo"
}
