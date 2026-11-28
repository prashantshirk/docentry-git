package handler

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

type AdminHandler struct {
	controlDB   *control.DB
	tenantCache *tenant.Cache
	jwtSecret   string
	baseDataDir string
	apiURL      string
}

func NewAdminHandler(controlDB *control.DB, tenantCache *tenant.Cache, jwtSecret, baseDataDir string) *AdminHandler {
	return &AdminHandler{
		controlDB:   controlDB,
		tenantCache: tenantCache,
		jwtSecret:   jwtSecret,
		baseDataDir: baseDataDir,
		apiURL:      "https://api.yourdomain.com",
	}
}

type AdminLoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

func (h *AdminHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req AdminLoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	admin, err := h.controlDB.GetAdminUserByEmail(r.Context(), req.Email)
	if err != nil {
		response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid admin credentials")
		return
	}

	match, err := auth.VerifyPassword(req.Password, admin.PasswordHash)
	if err != nil || !match {
		response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid admin credentials")
		return
	}

	token, err := auth.GenerateAdminToken(h.jwtSecret, admin.ID, admin.Email)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to generate admin token")
		return
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), admin.ID, "LOGIN", "admin_user", admin.ID, "Super admin logged in", r.RemoteAddr)

	response.JSON(w, http.StatusOK, map[string]any{
		"access_token": token,
		"admin": map[string]any{
			"id":    admin.ID,
			"email": admin.Email,
			"role":  admin.Role,
		},
	})
}

var slugRegex = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

type CreateClinicRequest struct {
	Slug           string          `json:"slug"`
	Name           string          `json:"name"`
	AllowedOrigins string          `json:"allowed_origins"`
	Plan           string          `json:"plan"` // starter, pro, enterprise
	OwnerName      string          `json:"owner_name"`
	OwnerEmail     string          `json:"owner_email"`
	LogoURL        string          `json:"logo_url"`
	BrandColor     string          `json:"brand_color"`
	Tagline        string          `json:"tagline"`
	FrontendURL    string          `json:"frontend_url"`
	PortalFeatures *PortalFeatures `json:"portal_features,omitempty"`
}

func (h *AdminHandler) CreateClinic(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())

	var req CreateClinicRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Slug = strings.ToLower(strings.TrimSpace(req.Slug))
	req.Name = strings.TrimSpace(req.Name)
	req.OwnerEmail = strings.ToLower(strings.TrimSpace(req.OwnerEmail))
	req.OwnerName = strings.TrimSpace(req.OwnerName)

	if req.Slug == "" || req.Name == "" || req.OwnerEmail == "" || req.OwnerName == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "slug, name, owner_email, and owner_name are required")
		return
	}

	if len(req.Slug) < 3 || len(req.Slug) > 30 || !slugRegex.MatchString(req.Slug) {
		response.Error(w, http.StatusBadRequest, "INVALID_SLUG", "Slug must be 3-30 lowercase alphanumeric characters and hyphens")
		return
	}

	if req.AllowedOrigins == "" {
		req.AllowedOrigins = "*"
	}
	if req.Plan == "" {
		req.Plan = "starter"
	}

	// 1. Generate unique Clinic ID & Publishable Key
	clinicID := genRandomID("cln")
	publishableKey := fmt.Sprintf("cpk_%s_%s", req.Slug, genSecureToken(24))

	// 2. Register Clinic in control.db
	tenantRecord, err := h.controlDB.CreateTenant(r.Context(), clinicID, req.Slug, req.Name, publishableKey, req.AllowedOrigins, req.Plan)
	if err != nil {
		response.Error(w, http.StatusConflict, "CLINIC_EXISTS", "A clinic with this slug or ID already exists")
		return
	}

	// 3. Initialize Tenant SQLite Database and Run Migrations
	tdb, err := h.tenantCache.Get(r.Context(), req.Slug)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_INIT_FAILED", "Failed to initialize clinic database: "+err.Error())
		return
	}

	// 4. Create Owner User with One-Time Generated Password
	oneTimePassword := genSecureToken(16)
	hashedPassword, err := auth.HashPassword(oneTimePassword)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash owner password")
		return
	}

	if strings.TrimSpace(req.BrandColor) == "" {
		req.BrandColor = "#ff4f00"
	}
	pf := defaultPortalFeatures()
	if req.PortalFeatures != nil {
		pf = *req.PortalFeatures
	}
	pfBytes, _ := json.Marshal(pf)

	ownerID := genRandomID("usr")
	err = tdb.Write(r.Context(), func(db *sql.DB) error {
		query := `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, 'owner')`
		if _, err := db.ExecContext(r.Context(), query, ownerID, req.OwnerName, req.OwnerEmail, hashedPassword); err != nil {
			return err
		}
		_, err = db.ExecContext(r.Context(), `
			INSERT INTO clinic_settings (id, clinic_name, doctor_name, email, logo_url, brand_color, tagline, portal_features_json)
			VALUES (1, ?, ?, ?, ?, ?, ?, ?)
			ON CONFLICT(id) DO UPDATE SET
				clinic_name = excluded.clinic_name,
				doctor_name = excluded.doctor_name,
				email = excluded.email,
				logo_url = excluded.logo_url,
				brand_color = excluded.brand_color,
				tagline = excluded.tagline,
				portal_features_json = excluded.portal_features_json
		`, req.Name, req.OwnerName, req.OwnerEmail, strings.TrimSpace(req.LogoURL), strings.TrimSpace(req.BrandColor), strings.TrimSpace(req.Tagline), string(pfBytes))
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "OWNER_CREATION_FAILED", "Failed to create clinic owner: "+err.Error())
		return
	}

	// 5. Generate Ready-to-Copy Vercel Env Block
	vercelEnvLines := []string{
		fmt.Sprintf("VITE_CLINIC_ID=%s", clinicID),
		fmt.Sprintf("VITE_CLINIC_KEY=%s", publishableKey),
		fmt.Sprintf("VITE_API_URL=%s", h.apiURL),
		fmt.Sprintf("VITE_CLINIC_NAME=%s", req.Name),
		fmt.Sprintf("VITE_BRAND_COLOR=%s", strings.TrimSpace(req.BrandColor)),
	}
	if strings.TrimSpace(req.Tagline) != "" {
		vercelEnvLines = append(vercelEnvLines, fmt.Sprintf("VITE_CLINIC_TAGLINE=%s", strings.TrimSpace(req.Tagline)))
	}
	if strings.HasPrefix(strings.TrimSpace(req.LogoURL), "http") {
		vercelEnvLines = append(vercelEnvLines, fmt.Sprintf("VITE_LOGO_URL=%s", strings.TrimSpace(req.LogoURL)))
	}
	vercelEnv := strings.Join(vercelEnvLines, "\n")

	// 6. Send Owner Welcome Email with Temporary Master Password
	ownerEmailSent, ownerEmailNote := sendOwnerWelcomeEmail(
		req.OwnerEmail,
		req.OwnerName,
		req.Name,
		clinicID,
		publishableKey,
		oneTimePassword,
		h.apiURL,
		req.FrontendURL,
		"",
		"",
	)
	recordEmailLog(r.Context(), tdb, req.OwnerEmail, req.OwnerName, fmt.Sprintf("[%s] Your Clinic Workspace & Owner Credentials", req.Name), "owner_welcome", ownerEmailSent, ownerEmailNote, "", "")

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "CREATE", "clinic", clinicID, "Provisioned clinic "+req.Slug, r.RemoteAddr)

	response.JSON(w, http.StatusCreated, map[string]any{
		"clinic":           tenantRecord,
		"publishable_key":  publishableKey, // Shown ONCE
		"owner_email_sent": ownerEmailSent,
		"owner_email_note": ownerEmailNote,
		"owner": map[string]any{
			"id":                ownerID,
			"name":              req.OwnerName,
			"email":             req.OwnerEmail,
			"one_time_password": oneTimePassword, // Shown ONCE
		},
		"vercel_env": vercelEnv,
	})
}

type ClinicAdminSummary struct {
	ID             string  `json:"id"`
	Slug           string  `json:"slug"`
	Name           string  `json:"name"`
	Status         string  `json:"status"`
	Plan           string  `json:"plan"`
	AllowedOrigins string  `json:"allowed_origins"`
	DatabaseBytes  int64   `json:"database_bytes"`
	DatabaseSizeMB float64 `json:"database_size_mb"`
	LastActivity   string  `json:"last_activity"`
	CreatedAt      string  `json:"created_at"`
	DeletedAt      *string `json:"deleted_at,omitempty"`
}

func (h *AdminHandler) ListClinics(w http.ResponseWriter, r *http.Request) {
	includeDeleted := r.URL.Query().Get("include_deleted") == "true"
	tenants, err := h.controlDB.ListTenants(r.Context(), includeDeleted)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to list clinics")
		return
	}

	list := make([]ClinicAdminSummary, 0, len(tenants))
	for _, t := range tenants {
		summary := ClinicAdminSummary{
			ID:             t.ID,
			Slug:           t.Slug,
			Name:           t.Name,
			Status:         t.Status,
			Plan:           t.Plan,
			AllowedOrigins: t.AllowedOrigins,
			CreatedAt:      t.CreatedAt.Format(time.RFC3339),
		}
		if t.DeletedAt != nil {
			delStr := t.DeletedAt.Format(time.RFC3339)
			summary.DeletedAt = &delStr
		}

		// Calculate database file size on disk
		dbPath := filepath.Join(h.baseDataDir, "tenants", t.Slug+".db")
		if info, err := os.Stat(dbPath); err == nil {
			summary.DatabaseBytes = info.Size()
			summary.DatabaseSizeMB = float64(info.Size()) / (1024 * 1024)
		}

		// Inspect last activity from audit log if DB exists
		if tdb, err := h.tenantCache.Get(r.Context(), t.Slug); err == nil {
			var lastAct sql.NullString
			_ = tdb.DB().QueryRowContext(r.Context(), `SELECT MAX(created_at) FROM audit_log`).Scan(&lastAct)
			if lastAct.Valid && lastAct.String != "" {
				summary.LastActivity = lastAct.String
			} else {
				summary.LastActivity = summary.CreatedAt
			}
		}

		list = append(list, summary)
	}

	response.JSON(w, http.StatusOK, list)
}

func (h *AdminHandler) GetClinic(w http.ResponseWriter, r *http.Request) {
	clinicID := chi.URLParam(r, "id")
	t, err := h.controlDB.GetTenantByID(r.Context(), clinicID)
	if err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Clinic not found")
		return
	}

	dbPath := filepath.Join(h.baseDataDir, "tenants", t.Slug+".db")
	var sizeBytes int64
	if info, err := os.Stat(dbPath); err == nil {
		sizeBytes = info.Size()
	}

	var logoURL, brandColor, tagline, featuresRaw string
	if tdb, err := h.tenantCache.Get(r.Context(), t.Slug); err == nil {
		_ = tdb.DB().QueryRowContext(r.Context(), `
			SELECT COALESCE(logo_url, ''), COALESCE(brand_color, '#ff4f00'), COALESCE(tagline, ''), COALESCE(portal_features_json, '{}')
			FROM clinic_settings WHERE id = 1
		`).Scan(&logoURL, &brandColor, &tagline, &featuresRaw)
	}
	if strings.TrimSpace(brandColor) == "" {
		brandColor = "#ff4f00"
	}

	response.JSON(w, http.StatusOK, map[string]any{
		"clinic":           t,
		"database_bytes":   sizeBytes,
		"database_size_mb": float64(sizeBytes) / (1024 * 1024),
		"logo_url":         logoURL,
		"brand_color":      brandColor,
		"tagline":          tagline,
		"portal_features":  parsePortalFeatures(featuresRaw),
		"vercel_env_template": fmt.Sprintf("VITE_CLINIC_ID=%s\nVITE_CLINIC_KEY=<PUBLISHABLE_KEY>\nVITE_API_URL=%s\nVITE_CLINIC_NAME=%s\nVITE_BRAND_COLOR=%s", t.ID, h.apiURL, t.Name, brandColor),
	})
}

type UpdateClinicRequest struct {
	Name           string          `json:"name"`
	AllowedOrigins string          `json:"allowed_origins"`
	Plan           string          `json:"plan"`
	LogoURL        *string         `json:"logo_url,omitempty"`
	BrandColor     *string         `json:"brand_color,omitempty"`
	Tagline        *string         `json:"tagline,omitempty"`
	PortalFeatures *PortalFeatures `json:"portal_features,omitempty"`
}

func (h *AdminHandler) UpdateClinic(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	var req UpdateClinicRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	err := h.controlDB.UpdateTenant(r.Context(), clinicID, req.Name, req.AllowedOrigins, req.Plan)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to update clinic")
		return
	}

	if req.LogoURL != nil || req.BrandColor != nil || req.Tagline != nil || req.PortalFeatures != nil {
		if t, err := h.controlDB.GetTenantByID(r.Context(), clinicID); err == nil {
			if tdb, err := h.tenantCache.Get(r.Context(), t.Slug); err == nil {
				_ = tdb.Write(r.Context(), func(db *sql.DB) error {
					var curLogo, curColor, curTagline, curFeat string
					_ = db.QueryRowContext(r.Context(), `SELECT COALESCE(logo_url, ''), COALESCE(brand_color, '#ff4f00'), COALESCE(tagline, ''), COALESCE(portal_features_json, '{}') FROM clinic_settings WHERE id = 1`).Scan(&curLogo, &curColor, &curTagline, &curFeat)
					if req.LogoURL != nil {
						curLogo = strings.TrimSpace(*req.LogoURL)
					}
					if req.BrandColor != nil && strings.TrimSpace(*req.BrandColor) != "" {
						curColor = strings.TrimSpace(*req.BrandColor)
					}
					if req.Tagline != nil {
						curTagline = strings.TrimSpace(*req.Tagline)
					}
					if req.PortalFeatures != nil {
						if b, err := json.Marshal(*req.PortalFeatures); err == nil {
							curFeat = string(b)
						}
					}
					_, err := db.ExecContext(r.Context(), `
						INSERT INTO clinic_settings (id, clinic_name, logo_url, brand_color, tagline, portal_features_json, updated_at)
						VALUES (1, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
						ON CONFLICT(id) DO UPDATE SET
							clinic_name = excluded.clinic_name,
							logo_url = excluded.logo_url,
							brand_color = excluded.brand_color,
							tagline = excluded.tagline,
							portal_features_json = excluded.portal_features_json,
							updated_at = CURRENT_TIMESTAMP
					`, req.Name, curLogo, curColor, curTagline, curFeat)
					return err
				})
			}
		}
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "UPDATE", "clinic", clinicID, "Updated clinic metadata", r.RemoteAddr)
	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

func (h *AdminHandler) RotateKey(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	t, err := h.controlDB.GetTenantByID(r.Context(), clinicID)
	if err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Clinic not found")
		return
	}

	newKey := fmt.Sprintf("cpk_%s_%s", t.Slug, genSecureToken(24))
	newKeyHash := control.HashKey(newKey)

	if err := h.controlDB.RotateTenantKey(r.Context(), clinicID, newKeyHash); err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to rotate key")
		return
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "ROTATE_KEY", "clinic", clinicID, "Rotated publishable key", r.RemoteAddr)

	vercelEnv := fmt.Sprintf("VITE_CLINIC_ID=%s\nVITE_CLINIC_KEY=%s\nVITE_API_URL=%s", t.ID, newKey, h.apiURL)

	response.JSON(w, http.StatusOK, map[string]any{
		"clinic_id":       t.ID,
		"publishable_key": newKey, // Shown ONCE
		"vercel_env":      vercelEnv,
	})
}

func (h *AdminHandler) SetStatus(w http.ResponseWriter, r *http.Request, status string) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	if err := h.controlDB.SetTenantStatus(r.Context(), clinicID, status); err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to change status")
		return
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "SET_STATUS", "clinic", clinicID, "Set status to "+status, r.RemoteAddr)
	response.JSON(w, http.StatusOK, map[string]any{"success": true, "status": status})
}

func (h *AdminHandler) ResetOwnerPassword(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	t, err := h.controlDB.GetTenantByID(r.Context(), clinicID)
	if err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Clinic not found")
		return
	}

	tdb, err := h.tenantCache.Get(r.Context(), t.Slug)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to access clinic DB")
		return
	}

	newPassword := genSecureToken(16)
	hashed, err := auth.HashPassword(newPassword)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash password")
		return
	}

	var ownerEmail string
	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		err := tx.QueryRowContext(r.Context(), `SELECT email FROM users WHERE role = 'owner' LIMIT 1`).Scan(&ownerEmail)
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(r.Context(), `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE role = 'owner'`, hashed)
		if err != nil {
			return err
		}
		// Revoke all refresh tokens
		_, _ = tx.ExecContext(r.Context(), `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP`)
		return nil
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to reset owner password")
		return
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "RESET_PASSWORD", "clinic", clinicID, "Reset owner password for "+ownerEmail, r.RemoteAddr)

	response.JSON(w, http.StatusOK, map[string]any{
		"owner_email":        ownerEmail,
		"new_owner_password": newPassword, // Shown ONCE
	})
}

func (h *AdminHandler) DownloadBackup(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	t, err := h.controlDB.GetTenantByID(r.Context(), clinicID)
	if err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Clinic not found")
		return
	}

	tdb, err := h.tenantCache.Get(r.Context(), t.Slug)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to open clinic DB")
		return
	}

	// Create safe backup copy using SQLite VACUUM INTO
	tempBackup := filepath.Join(os.TempDir(), fmt.Sprintf("backup_%s_%d.db", t.Slug, time.Now().UnixNano()))
	defer os.Remove(tempBackup)

	// SQLite VACUUM INTO safely checkpoints WAL and creates an atomic standalone DB snapshot
	err = tdb.Write(r.Context(), func(db *sql.DB) error {
		_, err := db.ExecContext(r.Context(), fmt.Sprintf("VACUUM INTO '%s'", tempBackup))
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "BACKUP_FAILED", "Failed to generate vacuum backup: "+err.Error())
		return
	}

	f, err := os.Open(tempBackup)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "FS_ERROR", "Failed to read backup file")
		return
	}
	defer f.Close()

	backupFileName := fmt.Sprintf("%s-backup-%s.db", t.Slug, time.Now().Format("2006-01-02-150405"))
	w.Header().Set("Content-Type", "application/x-sqlite3")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s"`, backupFileName))

	_, _ = io.Copy(w, f)
	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "BACKUP", "clinic", clinicID, "Downloaded database backup", r.RemoteAddr)
}

func (h *AdminHandler) DeleteClinic(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.AdminFromContext(r.Context())
	clinicID := chi.URLParam(r, "id")

	t, err := h.controlDB.GetTenantByID(r.Context(), clinicID)
	if err != nil {
		response.Error(w, http.StatusNotFound, "NOT_FOUND", "Clinic not found")
		return
	}

	confirm := r.URL.Query().Get("confirm") == "true"
	force := r.URL.Query().Get("force") == "true"

	if !confirm {
		// 1. Soft delete: Mark deleted_at and status = 'deleted'
		if err := h.controlDB.SoftDeleteTenant(r.Context(), clinicID); err != nil {
			response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to soft-delete clinic")
			return
		}
		_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "SOFT_DELETE", "clinic", clinicID, "Soft-deleted clinic", r.RemoteAddr)
		response.JSON(w, http.StatusOK, map[string]any{
			"status":  "deleted",
			"message": "Clinic marked as deleted. Can be hard-deleted with ?confirm=true after 7 days.",
		})
		return
	}

	// 2. Hard delete: check if soft-deleted >= 7 days ago (or forced)
	canHardDelete := force
	if !canHardDelete && t.DeletedAt != nil {
		if time.Since(*t.DeletedAt) >= 7*24*time.Hour {
			canHardDelete = true
		}
	}

	if !canHardDelete {
		response.Error(w, http.StatusBadRequest, "HOLD_PERIOD_ACTIVE", "Hard deletion requires the clinic to be in soft-deleted state for at least 7 days")
		return
	}

	// Purge from cache
	h.tenantCache.CloseIdle(0)

	// Remove physical files
	dbPattern := filepath.Join(h.baseDataDir, "tenants", t.Slug+".db*")
	matches, _ := filepath.Glob(dbPattern)
	for _, m := range matches {
		_ = os.Remove(m)
	}
	filesDir := filepath.Join(h.baseDataDir, "tenants", t.Slug)
	_ = os.RemoveAll(filesDir)

	// Remove from control.db
	if err := h.controlDB.HardDeleteTenant(r.Context(), clinicID); err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to hard-delete record")
		return
	}

	_ = h.controlDB.RecordAdminAudit(r.Context(), claims.AdminID, "HARD_DELETE", "clinic", clinicID, "Permanently purged clinic files and records", r.RemoteAddr)

	response.JSON(w, http.StatusOK, map[string]any{
		"purged":  true,
		"message": "Clinic files and records permanently deleted.",
	})
}

func genSecureToken(length int) string {
	b := make([]byte, length)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)[:length]
}
