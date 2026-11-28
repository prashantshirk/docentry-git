package handler

import (
	"database/sql"
	"encoding/json"
	"errors"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/audit"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type ServiceHandler struct{}

func NewServiceHandler() *ServiceHandler {
	return &ServiceHandler{}
}

type ServiceItem struct {
	ID              string  `json:"id"`
	Name            string  `json:"name"`
	DurationMinutes int     `json:"duration_minutes"`
	PriceCents      int     `json:"price_cents"`
	Description     *string `json:"description,omitempty"`
	IsActive        bool    `json:"is_active"`
}

func (h *ServiceHandler) List(w http.ResponseWriter, r *http.Request) {
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	query := `
		SELECT id, name, duration_minutes, price_cents, description, is_active
		FROM services
		WHERE deleted_at IS NULL
		ORDER BY name ASC
	`
	rows, err := tdb.DB().QueryContext(r.Context(), query)
	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to query services")
		return
	}
	defer rows.Close()

	services := make([]ServiceItem, 0)
	for rows.Next() {
		var s ServiceItem
		var activeInt int
		if err := rows.Scan(&s.ID, &s.Name, &s.DurationMinutes, &s.PriceCents, &s.Description, &activeInt); err != nil {
			response.Error(w, http.StatusInternalServerError, "SCAN_ERROR", "Failed to parse service")
			return
		}
		s.IsActive = activeInt == 1
		services = append(services, s)
	}

	response.JSON(w, http.StatusOK, services)
}

type ServicePayload struct {
	Name            string  `json:"name"`
	DurationMinutes int     `json:"duration_minutes"`
	PriceCents      int     `json:"price_cents"`
	Description     *string `json:"description,omitempty"`
	IsActive        *bool   `json:"is_active,omitempty"`
}

func (h *ServiceHandler) Create(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())

	var req ServicePayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	req.Name = strings.TrimSpace(req.Name)
	if req.Name == "" {
		response.Error(w, http.StatusBadRequest, "MISSING_NAME", "Service name is required")
		return
	}
	if req.DurationMinutes <= 0 {
		req.DurationMinutes = 15
	}

	activeInt := 1
	if req.IsActive != nil && !*req.IsActive {
		activeInt = 0
	}

	id := genRandomID("srv")
	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		query := `INSERT INTO services (id, name, duration_minutes, price_cents, description, is_active) VALUES (?, ?, ?, ?, ?, ?)`
		_, err := tx.ExecContext(r.Context(), query, id, req.Name, req.DurationMinutes, req.PriceCents, req.Description, activeInt)
		if err != nil {
			return err
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "CREATE", "service", id, "Created service "+req.Name))
	})

	if err != nil {
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", "Failed to create service")
		return
	}

	response.JSON(w, http.StatusCreated, map[string]any{"id": id, "name": req.Name})
}

func (h *ServiceHandler) Update(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	serviceID := chi.URLParam(r, "id")

	var req ServicePayload
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		response.Error(w, http.StatusBadRequest, "INVALID_REQUEST", "Malformed JSON body")
		return
	}

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		var exists int
		_ = tx.QueryRowContext(r.Context(), `SELECT COUNT(1) FROM services WHERE id = ? AND deleted_at IS NULL`, serviceID).Scan(&exists)
		if exists == 0 {
			return errors.New("NOT_FOUND")
		}

		query := `
			UPDATE services SET
				name = COALESCE(NULLIF(?, ''), name),
				duration_minutes = CASE WHEN ? > 0 THEN ? ELSE duration_minutes END,
				price_cents = CASE WHEN ? >= 0 THEN ? ELSE price_cents END,
				description = COALESCE(?, description),
				updated_at = CURRENT_TIMESTAMP
			WHERE id = ?
		`
		_, err := tx.ExecContext(r.Context(), query, req.Name, req.DurationMinutes, req.DurationMinutes, req.PriceCents, req.PriceCents, req.Description, serviceID)
		if err != nil {
			return err
		}

		if req.IsActive != nil {
			activeInt := 0
			if *req.IsActive {
				activeInt = 1
			}
			_, _ = tx.ExecContext(r.Context(), `UPDATE services SET is_active = ? WHERE id = ?`, activeInt, serviceID)
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "UPDATE", "service", serviceID, "Updated service"))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Service not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

func (h *ServiceHandler) Delete(w http.ResponseWriter, r *http.Request) {
	claims, _ := middleware.UserFromContext(r.Context())
	tdb, _ := middleware.TenantDBFromContext(r.Context())
	serviceID := chi.URLParam(r, "id")

	err := tdb.WriteTx(r.Context(), func(tx *sql.Tx) error {
		res, err := tx.ExecContext(r.Context(), `UPDATE services SET deleted_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL`, serviceID)
		if err != nil {
			return err
		}
		n, _ := res.RowsAffected()
		if n == 0 {
			return errors.New("NOT_FOUND")
		}

		return audit.Record(r.Context(), tx, audit.FromRequest(r, claims.UserID, "DELETE", "service", serviceID, "Soft-deleted service"))
	})

	if err != nil {
		if err.Error() == "NOT_FOUND" {
			response.Error(w, http.StatusNotFound, "NOT_FOUND", "Service not found")
			return
		}
		response.Error(w, http.StatusInternalServerError, "DB_ERROR", err.Error())
		return
	}

	response.JSON(w, http.StatusOK, map[string]any{"success": true})
}

