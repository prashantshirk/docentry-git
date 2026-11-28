package handler

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type ChatHandler struct{}

func NewChatHandler() *ChatHandler {
	return &ChatHandler{}
}

type ChatMember struct {
	ID             string `json:"id"`
	Name           string `json:"name"`
	Role           string `json:"role"` // owner, doctor, receptionist, staff
	Specialization string `json:"specialization,omitempty"`
}

func (h *ChatHandler) GetMembers(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	members := make([]ChatMember, 0)

	uRows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT u.id, u.name, u.role, COALESCE(dp.specialization, '')
		FROM users u
		LEFT JOIN doctor_profiles dp ON u.id = dp.user_id
		ORDER BY u.name ASC
	`)
	if err == nil {
		defer uRows.Close()
		for uRows.Next() {
			var m ChatMember
			if err := uRows.Scan(&m.ID, &m.Name, &m.Role, &m.Specialization); err == nil {
				members = append(members, m)
			}
		}
	}

	response.JSON(w, http.StatusOK, members)
}

type ChatMessageItem struct {
	ID            string `json:"id"`
	ChannelType   string `json:"channel_type"` // doctor | staff
	SenderID      string `json:"sender_id"`
	SenderName    string `json:"sender_name"`
	SenderRole    string `json:"sender_role"`
	RecipientID   string `json:"recipient_id"`
	RecipientName string `json:"recipient_name"`
	Message       string `json:"message"`
	CreatedAt     string `json:"created_at"`
}

func (h *ChatHandler) ListMessages(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	channel := strings.TrimSpace(r.URL.Query().Get("channel"))
	recipientID := strings.TrimSpace(r.URL.Query().Get("recipient_id"))

	query := `
		SELECT id, channel_type, sender_id, sender_name, sender_role,
		       COALESCE(recipient_id, ''), COALESCE(recipient_name, ''), message, created_at
		FROM internal_messages
		WHERE 1=1
	`
	args := make([]any, 0)
	if channel != "" {
		query += ` AND channel_type = ?`
		args = append(args, channel)
	}
	if recipientID != "" {
		query += ` AND (recipient_id = ? OR sender_id = ? OR recipient_id = '')`
		args = append(args, recipientID, recipientID)
	}
	query += ` ORDER BY created_at ASC LIMIT 200`

	rows, err := tdb.DB().QueryContext(r.Context(), query, args...)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load messages")
		return
	}
	defer rows.Close()

	items := make([]ChatMessageItem, 0)
	for rows.Next() {
		var m ChatMessageItem
		if err := rows.Scan(
			&m.ID, &m.ChannelType, &m.SenderID, &m.SenderName, &m.SenderRole,
			&m.RecipientID, &m.RecipientName, &m.Message, &m.CreatedAt,
		); err == nil {
			items = append(items, m)
		}
	}

	response.JSON(w, http.StatusOK, items)
}

func (h *ChatHandler) SendMessage(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req struct {
		ChannelType   string `json:"channel_type"` // doctor | staff
		RecipientID   string `json:"recipient_id"`
		RecipientName string `json:"recipient_name"`
		Message       string `json:"message"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}
	req.Message = strings.TrimSpace(req.Message)
	if req.Message == "" {
		response.Error(w, http.StatusBadRequest, "EMPTY_MESSAGE", "Message cannot be empty")
		return
	}
	channel := strings.ToLower(strings.TrimSpace(req.ChannelType))
	if channel != "doctor" && channel != "staff" {
		channel = "staff"
	}

	senderID := "system"
	senderName := "Clinic User"
	senderRole := "staff"
	if claims != nil {
		senderID = claims.UserID
		senderRole = claims.Role
		_ = tdb.DB().QueryRowContext(r.Context(), `SELECT name FROM users WHERE id = ?`, claims.UserID).Scan(&senderName)
		if strings.TrimSpace(senderName) == "" {
			senderName = claims.Email
		}
	}

	msgID := genRandomID("msg")
	err := tdb.Write(r.Context(), func(db *sql.DB) error {
		_, err := db.ExecContext(r.Context(), `
			INSERT INTO internal_messages (id, channel_type, sender_id, sender_name, sender_role, recipient_id, recipient_name, message)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?)
		`, msgID, channel, senderID, senderName, senderRole, strings.TrimSpace(req.RecipientID), strings.TrimSpace(req.RecipientName), req.Message)
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save message")
		return
	}

	response.JSON(w, http.StatusCreated, ChatMessageItem{
		ID:            msgID,
		ChannelType:   channel,
		SenderID:      senderID,
		SenderName:    senderName,
		SenderRole:    senderRole,
		RecipientID:   strings.TrimSpace(req.RecipientID),
		RecipientName: strings.TrimSpace(req.RecipientName),
		Message:       req.Message,
	})
}

type PatientChatThread struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Phone string `json:"phone"`
}

type PatientChatMessage struct {
	ID          string `json:"id"`
	PatientID   string `json:"patient_id"`
	PatientName string `json:"patient_name"`
	ChannelType string `json:"channel_type"` // doctor | staff
	DoctorID    string `json:"doctor_id"`
	SenderType  string `json:"sender_type"` // patient | doctor | staff
	SenderID    string `json:"sender_id"`
	SenderName  string `json:"sender_name"`
	Message     string `json:"message"`
	ImageData   string `json:"image_data,omitempty"`
	CreatedAt   string `json:"created_at"`
}

func sanitizeChatImageData(raw string) (string, bool) {
	img := strings.TrimSpace(raw)
	if img == "" {
		return "", true
	}
	if !strings.HasPrefix(img, "data:image/") || len(img) > 4*1024*1024 {
		return "", false
	}
	return img, true
}

func resolveClinicChatChannel(role string) string {
	r := strings.ToLower(strings.TrimSpace(role))
	if r == "doctor" || r == "owner" {
		return "doctor"
	}
	return "staff"
}

func (h *ChatHandler) ListPatients(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, name, phone FROM patients WHERE deleted_at IS NULL ORDER BY name ASC LIMIT 200
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list patients")
		return
	}
	defer rows.Close()

	items := make([]PatientChatThread, 0)
	for rows.Next() {
		var p PatientChatThread
		if err := rows.Scan(&p.ID, &p.Name, &p.Phone); err == nil {
			items = append(items, p)
		}
	}
	response.JSON(w, http.StatusOK, items)
}

func (h *ChatHandler) ListClinicPatientMessages(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	patientID := strings.TrimSpace(r.URL.Query().Get("patient_id"))
	if patientID == "" {
		response.JSON(w, http.StatusOK, []PatientChatMessage{})
		return
	}

	// Strictly isolate channels: doctors/owners see 'doctor' channel only; staff/receptionists see 'staff' channel only
	role := ""
	if claims != nil {
		role = claims.Role
	}
	channel := resolveClinicChatChannel(role)

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, patient_id, COALESCE(patient_name, ''), channel_type, COALESCE(doctor_id, ''),
		       sender_type, sender_id, sender_name, message, COALESCE(image_data, ''), created_at
		FROM patient_messages
		WHERE UPPER(patient_id) = UPPER(?) AND channel_type = ?
		ORDER BY created_at ASC LIMIT 200
	`, patientID, channel)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load patient messages")
		return
	}
	defer rows.Close()

	items := make([]PatientChatMessage, 0)
	for rows.Next() {
		var m PatientChatMessage
		if err := rows.Scan(
			&m.ID, &m.PatientID, &m.PatientName, &m.ChannelType, &m.DoctorID,
			&m.SenderType, &m.SenderID, &m.SenderName, &m.Message, &m.ImageData, &m.CreatedAt,
		); err == nil {
			items = append(items, m)
		}
	}
	response.JSON(w, http.StatusOK, items)
}

func (h *ChatHandler) SendClinicPatientMessage(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req struct {
		PatientID string `json:"patient_id"`
		Message   string `json:"message"`
		ImageData string `json:"image_data"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}
	req.PatientID = strings.TrimSpace(req.PatientID)
	req.Message = strings.TrimSpace(req.Message)
	imgData, ok := sanitizeChatImageData(req.ImageData)
	if !ok {
		response.Error(w, http.StatusBadRequest, "INVALID_IMAGE", "Invalid image format or image exceeds 4MB limit")
		return
	}
	if req.PatientID == "" || (req.Message == "" && imgData == "") {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "patient_id and a message or image are required")
		return
	}

	var patientName string
	_ = tdb.DB().QueryRowContext(r.Context(), `SELECT name FROM patients WHERE UPPER(id) = UPPER(?) LIMIT 1`, req.PatientID).Scan(&patientName)

	role := "staff"
	senderID := "system"
	senderName := "Clinic Staff"
	if claims != nil {
		role = claims.Role
		senderID = claims.UserID
		_ = tdb.DB().QueryRowContext(r.Context(), `SELECT name FROM users WHERE id = ?`, claims.UserID).Scan(&senderName)
		if strings.TrimSpace(senderName) == "" {
			senderName = claims.Email
		}
	}
	channel := resolveClinicChatChannel(role)
	senderType := channel
	doctorID := ""
	if channel == "doctor" {
		doctorID = senderID
	}

	msgID := genRandomID("pmsg")
	err := tdb.Write(r.Context(), func(db *sql.DB) error {
		_, err := db.ExecContext(r.Context(), `
			INSERT INTO patient_messages (id, patient_id, patient_name, channel_type, doctor_id, sender_type, sender_id, sender_name, message, image_data)
			VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
		`, msgID, req.PatientID, patientName, channel, doctorID, senderType, senderID, senderName, req.Message, imgData)
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save message")
		return
	}

	response.JSON(w, http.StatusCreated, PatientChatMessage{
		ID:          msgID,
		PatientID:   req.PatientID,
		PatientName: patientName,
		ChannelType: channel,
		DoctorID:    doctorID,
		SenderType:  senderType,
		SenderID:    senderID,
		SenderName:  senderName,
		Message:     req.Message,
		ImageData:   imgData,
	})
}

func (h *ChatHandler) PortalListDoctors(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT u.id, u.name, COALESCE(dp.specialization, '')
		FROM users u
		LEFT JOIN doctor_profiles dp ON u.id = dp.user_id
		WHERE u.role IN ('doctor', 'owner')
		ORDER BY u.name ASC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list doctors")
		return
	}
	defer rows.Close()

	type docOpt struct {
		ID             string `json:"id"`
		Name           string `json:"name"`
		Specialization string `json:"specialization"`
	}
	items := make([]docOpt, 0)
	for rows.Next() {
		var d docOpt
		if err := rows.Scan(&d.ID, &d.Name, &d.Specialization); err == nil {
			items = append(items, d)
		}
	}
	response.JSON(w, http.StatusOK, items)
}

func (h *ChatHandler) PortalListMessages(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.PatientFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	if claims == nil {
		response.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Patient authentication required")
		return
	}

	channel := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("channel")))
	if channel != "doctor" && channel != "staff" {
		channel = "doctor"
	}

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, patient_id, COALESCE(patient_name, ''), channel_type, COALESCE(doctor_id, ''),
		       sender_type, sender_id, sender_name, message, COALESCE(image_data, ''), created_at
		FROM patient_messages
		WHERE UPPER(patient_id) = UPPER(?) AND channel_type = ?
		ORDER BY created_at ASC LIMIT 200
	`, claims.PatientID, channel)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to load messages")
		return
	}
	defer rows.Close()

	items := make([]PatientChatMessage, 0)
	for rows.Next() {
		var m PatientChatMessage
		if err := rows.Scan(
			&m.ID, &m.PatientID, &m.PatientName, &m.ChannelType, &m.DoctorID,
			&m.SenderType, &m.SenderID, &m.SenderName, &m.Message, &m.ImageData, &m.CreatedAt,
		); err == nil {
			items = append(items, m)
		}
	}
	response.JSON(w, http.StatusOK, items)
}

func (h *ChatHandler) PortalSendMessage(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.PatientFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	if claims == nil {
		response.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Patient authentication required")
		return
	}

	var req struct {
		ChannelType string `json:"channel_type"` // doctor | staff
		DoctorID    string `json:"doctor_id"`
		Message     string `json:"message"`
		ImageData   string `json:"image_data"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}
	req.Message = strings.TrimSpace(req.Message)
	imgData, ok := sanitizeChatImageData(req.ImageData)
	if !ok {
		response.Error(w, http.StatusBadRequest, "INVALID_IMAGE", "Invalid image format or image exceeds 4MB limit")
		return
	}
	if req.Message == "" && imgData == "" {
		response.Error(w, http.StatusBadRequest, "EMPTY_MESSAGE", "Message or image cannot be empty")
		return
	}
	channel := strings.ToLower(strings.TrimSpace(req.ChannelType))
	if channel != "doctor" && channel != "staff" {
		channel = "doctor"
	}

	msgID := genRandomID("pmsg")
	err := tdb.Write(r.Context(), func(db *sql.DB) error {
		_, err := db.ExecContext(r.Context(), `
			INSERT INTO patient_messages (id, patient_id, patient_name, channel_type, doctor_id, sender_type, sender_id, sender_name, message, image_data)
			VALUES (?, ?, ?, ?, ?, 'patient', ?, ?, ?, ?)
		`, msgID, claims.PatientID, claims.PatientName, channel, strings.TrimSpace(req.DoctorID), claims.PatientID, claims.PatientName, req.Message, imgData)
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save message")
		return
	}

	response.JSON(w, http.StatusCreated, PatientChatMessage{
		ID:          msgID,
		PatientID:   claims.PatientID,
		PatientName: claims.PatientName,
		ChannelType: channel,
		DoctorID:    strings.TrimSpace(req.DoctorID),
		SenderType:  "patient",
		SenderID:    claims.PatientID,
		SenderName:  claims.PatientName,
		Message:     req.Message,
		ImageData:   imgData,
	})
}
