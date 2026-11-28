package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type UserHandler struct{}

func NewUserHandler() *UserHandler {
	return &UserHandler{}
}

type UserRecord struct {
	ID        string `json:"id"`
	Name      string `json:"name"`
	Email     string `json:"email"`
	Role      string `json:"role"`
	CreatedAt string `json:"created_at"`
	UpdatedAt string `json:"updated_at"`
}

func (h *UserHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	rows, err := tdb.DB().QueryContext(r.Context(), `
		SELECT id, name, email, role, created_at, updated_at
		FROM users ORDER BY created_at DESC
	`)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query users")
		return
	}
	defer rows.Close()

	users := make([]UserRecord, 0)
	for rows.Next() {
		var u UserRecord
		if err := rows.Scan(&u.ID, &u.Name, &u.Email, &u.Role, &u.CreatedAt, &u.UpdatedAt); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to parse users")
			return
		}
		users = append(users, u)
	}

	response.JSON(w, http.StatusOK, users)
}

type CreateUserRequest struct {
	Name     string `json:"name"`
	Email    string `json:"email"`
	Password string `json:"password"`
	Role     string `json:"role"` // doctor, receptionist
}

func (h *UserHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req CreateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	req.Email = strings.ToLower(strings.TrimSpace(req.Email))
	req.Role = strings.ToLower(strings.TrimSpace(req.Role))

	if req.Name == "" || req.Email == "" || req.Password == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_FIELDS", "Name, email, and password are required")
		return
	}

	if req.Role != "doctor" && req.Role != "receptionist" && req.Role != "staff" {
		response.Error(w, http.StatusBadRequest, "INVALID_ROLE", "Role must be 'doctor', 'staff', or 'receptionist'")
		return
	}

	if len(req.Password) < 8 {
		response.Error(w, http.StatusBadRequest, "WEAK_PASSWORD", "Password must be at least 8 characters")
		return
	}

	// Check email uniqueness
	var count int
	_ = tdb.DB().QueryRowContext(r.Context(), `SELECT COUNT(1) FROM users WHERE email = ?`, req.Email).Scan(&count)
	if count > 0 {
		response.Error(w, http.StatusConflict, "EMAIL_EXISTS", "A user with this email already exists")
		return
	}

	hashedPassword, err := auth.HashPassword(req.Password)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "HASH_ERROR", "Failed to hash password")
		return
	}

	userID := genRandomID("usr")
	err = tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `INSERT INTO users (id, name, email, password_hash, role) VALUES (?, ?, ?, ?, ?)`
		_, err := tx.ExecContext(r.Context(), query, userID, req.Name, req.Email, hashedPassword, req.Role)
		if err != nil {
			return err
		}

		auditMsg := "Created user " + req.Email + " with role " + req.Role
		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "user", userID, auditMsg))
	})
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create user")
		return
	}

	response.JSON(w, http.StatusCreated, UserRecord{
		ID:    userID,
		Name:  req.Name,
		Email: req.Email,
		Role:  req.Role,
	})
}

type UpdateUserRequest struct {
	Name     *string `json:"name"`
	Role     *string `json:"role"`
	Password *string `json:"password"`
}

func (h *UserHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	targetID := chi.URLParam(r, "id")

	var req UpdateUserRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var currentRole string
		err := tx.QueryRowContext(r.Context(), `SELECT role FROM users WHERE id = ?`, targetID).Scan(&currentRole)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("USER_NOT_FOUND")
		}
		if err != nil {
			return err
		}

		if req.Name != nil && *req.Name != "" {
			_, err = tx.ExecContext(r.Context(), `UPDATE users SET name = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, *req.Name, targetID)
			if err != nil {
				return err
			}
		}

		if req.Role != nil {
			role := strings.ToLower(strings.TrimSpace(*req.Role))
			if role != "owner" && role != "doctor" && role != "receptionist" {
				return errors.New("INVALID_ROLE")
			}
			_, err = tx.ExecContext(r.Context(), `UPDATE users SET role = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, role, targetID)
			if err != nil {
				return err
			}
		}

		if req.Password != nil && len(*req.Password) >= 8 {
			hashed, err := auth.HashPassword(*req.Password)
			if err != nil {
				return err
			}
			_, err = tx.ExecContext(r.Context(), `UPDATE users SET password_hash = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`, hashed, targetID)
			if err != nil {
				return err
			}
			// Revoke active sessions for updated user
			_, _ = tx.ExecContext(r.Context(), `UPDATE refresh_tokens SET revoked_at = CURRENT_TIMESTAMP WHERE user_id = ?`, targetID)
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "UPDATE", "user", targetID, "Updated user details"))
	})

	if err != nil {
		if err.Error() == "USER_NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "User not found")
			return
		}
		if err.Error() == "INVALID_ROLE" {
			response.Error(w, http.StatusBadRequest, "INVALID_ROLE", "Invalid role specified")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

func (h *UserHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	targetID := chi.URLParam(r, "id")

	if claims.UserID == targetID {
		response.Error(w, http.StatusBadRequest, "CANNOT_DELETE_SELF", "You cannot delete your own account")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var role string
		err := tx.QueryRowContext(r.Context(), `SELECT role FROM users WHERE id = ?`, targetID).Scan(&role)
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New("USER_NOT_FOUND")
		}
		if err != nil {
			return err
		}

		// If deleting an owner, ensure at least one other owner remains
		if role == "owner" {
			var ownerCount int
			_ = tx.QueryRowContext(r.Context(), `SELECT COUNT(1) FROM users WHERE role = 'owner' AND id != ?`, targetID).Scan(&ownerCount)
			if ownerCount < 1 {
				return errors.New("CANNOT_DELETE_LAST_OWNER")
			}
		}

		_, err = tx.ExecContext(r.Context(), `DELETE FROM users WHERE id = ?`, targetID)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "DELETE", "user", targetID, "User deleted"))
	})

	if err != nil {
		if err.Error() == "USER_NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "User not found")
			return
		}
		if err.Error() == "CANNOT_DELETE_LAST_OWNER" {
			response.Error(w, http.StatusBadRequest, "LAST_OWNER", "Cannot delete the last owner of the clinic")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

