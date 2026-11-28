package handler

import (
	"crypto/rand"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strings"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type AuthHandler struct {
	jwtSecret string
	isProd    bool
	lockout   *auth.LockoutManager
}

func NewAuthHandler(jwtSecret string, isProd bool, lockout *auth.LockoutManager) *AuthHandler {
	return &AuthHandler{
		jwtSecret: jwtSecret,
		isProd:    isProd,
		lockout:   lockout,
	}
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type UserDTO struct {
	ID    string `json:"id"`
	Name  string `json:"name"`
	Email string `json:"email"`
	Role  string `json:"role"`
}

type LoginResponse struct {
	AccessToken string  `json:"access_token"`
	ExpiresIn   int     `json:"expires_in"` // seconds (900 = 15m)
	User        UserDTO `json:"user"`
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	if req.Email == "" || req.Password == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_CREDENTIALS", "Email and password are required")
		return
	}

	// 1. Lockout Check
	lockoutKey := auth.LockoutKey(tenant.ID, req.Email)
	if locked, remaining := h.lockout.Check(lockoutKey); locked {
		response.Error(w, http.StatusTooManyRequests, "ACCOUNT_LOCKED",
			fmt.Sprintf("Too many failed attempts. Try again in %d seconds", int(remaining.Seconds())))
		return
	}

	// 2. Fetch User by Email
	var user UserDTO
	var passwordHash string
	query := `SELECT id, name, email, password_hash, role FROM users WHERE email = ?`
	err := tdb.DB().QueryRowContext(r.Context(), query, req.Email).Scan(&user.ID, &user.Name, &user.Email, &passwordHash, &user.Role)
	if errors.Is(err, sql.ErrNoRows) {
		h.lockout.RecordFailure(lockoutKey)
		response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query user")
		return
	}

	// 3. Verify Argon2id Password
	match, err := auth.VerifyPassword(req.Password, passwordHash)
	if err != nil || !match {
		h.lockout.RecordFailure(lockoutKey)
		response.Error(w, http.StatusUnauthorized, "INVALID_CREDENTIALS", "Invalid email or password")
		return
	}

	// Reset lockout on successful login
	h.lockout.Reset(lockoutKey)

	// 4. Generate 15-Minute Access Token
	accessToken, err := auth.GenerateAccessToken(h.jwtSecret, user.ID, tenant.ID, user.Role, user.Email)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_GEN_ERROR", "Failed to generate access token")
		return
	}

	// 5. Generate Refresh Token and Persist Hash with Audit Log
	plainRefresh, refreshHash, err := auth.GenerateRefreshToken()
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_GEN_ERROR", "Failed to generate refresh token")
		return
	}

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		refreshID := genRandomID("ref")
		expiresAt := time.Now().Add(7 * 24 * time.Hour)
		_, err := tx.ExecContext(r.Context(), `
			INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)
		`, refreshID, user.ID, refreshHash, expiresAt)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, user.ID, "LOGIN", "user", user.ID, "User login successful"))
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_WRITE_ERROR", "Failed to store session")
		return
	}

	// Set httpOnly Secure SameSite cookie
	auth.SetRefreshTokenCookie(w, plainRefresh, h.isProd)

	response.JSON(w, http.StatusOK, LoginResponse{
		AccessToken: accessToken,
		ExpiresIn:   900,
		User:        user,
	})
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	tenant, _ := middleware.TenantFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	cookie, err := r.Cookie(auth.RefreshCookieName)
	if err != nil || cookie.Value == "" {
		response.Error(w, http.StatusUnauthorized, "MISSING_REFRESH_TOKEN", "Refresh token cookie is required")
		return
	}

	tokenHash := auth.HashRefreshToken(cookie.Value)

	var tokenID, userID, role, email string
	var expiresAt time.Time
	var revokedAt sql.NullTime

	query := `
		SELECT r.id, r.user_id, r.expires_at, r.revoked_at, u.role, u.email
		FROM refresh_tokens r
		JOIN users u ON r.user_id = u.id
		WHERE r.token_hash = ?
	`
	row := tdb.DB().QueryRowContext(r.Context(), query, tokenHash)
	if err := row.Scan(&tokenID, &userID, &expiresAt, &revokedAt, &role, &email); err != nil {
		auth.ClearRefreshTokenCookie(w, h.isProd)
		response.Error(w, http.StatusUnauthorized, "INVALID_REFRESH_TOKEN", "Refresh token is invalid or revoked")
		return
	}

	if revokedAt.Valid || time.Now().After(expiresAt) {
		auth.ClearRefreshTokenCookie(w, h.isProd)
		response.Error(w, http.StatusUnauthorized, "EXPIRED_REFRESH_TOKEN", "Refresh token is expired or revoked")
		return
	}

	// Token Rotation: revoke old token and issue new refresh token
	newPlain, newHash, err := auth.GenerateRefreshToken()
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to rotate token")
		return
	}

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		// Revoke old
		_, err := tx.ExecContext(r.Context(), `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE id = ?`, tokenID)
		if err != nil {
			return err
		}
		// Insert new
		newID := genRandomID("ref")
		newExpires := time.Now().Add(7 * 24 * time.Hour)
		_, err = tx.ExecContext(r.Context(), `
			INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at)
			VALUES (?, ?, ?, ?)
		`, newID, userID, newHash, newExpires)
		return err
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to save rotated token")
		return
	}

	// Generate new access token
	newAccess, err := auth.GenerateAccessToken(h.jwtSecret, userID, tenant.ID, role, email)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "TOKEN_ERROR", "Failed to generate access token")
		return
	}

	auth.SetRefreshTokenCookie(w, newPlain, h.isProd)
	response.JSON(w, http.StatusOK, map[string]any{
		"access_token": newAccess,
		"expires_in":   900,
	})
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	if cookie, err := r.Cookie(auth.RefreshCookieName); err == nil && cookie.Value != "" {
		tokenHash := auth.HashRefreshToken(cookie.Value)
		_ = tdb.Write(r.Context(), func(db *sql.DB) error {
			_, err := db.ExecContext(r.Context(), `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE token_hash = ?`, tokenHash)
			return err
		})
	}

	auth.ClearRefreshTokenCookie(w, h.isProd)
	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

type ChangePasswordRequest struct {
	CurrentPassword string `json:"current_password"`
	NewPassword     string `json:"new_password"`
}

func (h *AuthHandler) ChangePassword(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req ChangePasswordRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	if len(req.NewPassword) < 8 {
		response.Error(w, http.StatusBadRequest, "WEAK_PASSWORD", "New password must be at least 8 characters")
		return
	}

	var currentHash string
	err := tdb.DB().QueryRowContext(r.Context(), `SELECT password_hash FROM users WHERE id = ?`, claims.UserID).Scan(&currentHash)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to lookup user")
		return
	}

	match, err := auth.VerifyPassword(req.CurrentPassword, currentHash)
	if err != nil || !match {
		response.Error(w, http.StatusUnauthorized, "INVALID_CURRENT_PASSWORD", "Current password does not match")
		return
	}

	newHash, err := auth.HashPassword(req.NewPassword)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash password")
		return
	}

	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		_, err := tx.ExecContext(r.Context(), `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, newHash, claims.UserID)
		if err != nil {
			return err
		}

		// Revoke all existing refresh tokens on password change
		_, err = tx.ExecContext(r.Context(), `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?`, claims.UserID)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CHANGE_PASSWORD", "user", claims.UserID, "Password changed"))
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to update password")
		return
	}

	auth.ClearRefreshTokenCookie(w, h.isProd)
	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

func genRandomID(prefix string) string {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	return fmt.Sprintf("%s_%s", prefix, hex.EncodeToString(b))
}

