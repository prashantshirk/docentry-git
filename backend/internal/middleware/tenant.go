package middleware

import (
	"context"
	"errors"
	"net/http"

	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

type contextKey string

const (
	tenantContextKey   contextKey = "clinic_tenant"
	tenantDBContextKey contextKey = "clinic_tenant_db"
)

func RequireTenant(controlDB *control.DB, cache *tenant.Cache) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			clinicID := r.Header.Get("X-Clinic-Id")
			clinicKey := r.Header.Get("X-Clinic-Key")

			if clinicID == "" || clinicKey == "" {
				response.Error(w, http.StatusUnauthorized, "MISSING_CLINIC_CREDENTIALS", "Headers X-Clinic-Id and X-Clinic-Key are required")
				return
			}

			// 1. Fetch tenant metadata from control.db
			t, err := controlDB.GetTenantByID(r.Context(), clinicID)
			if err != nil {
				if errors.Is(err, control.ErrTenantNotFound) {
					response.Error(w, http.StatusNotFound, "CLINIC_NOT_FOUND", "No clinic found for the provided ID")
					return
				}
				response.Error(w, http.StatusInternalServerError, "INTERNAL_ERROR", "Failed to resolve clinic")
				return
			}

			// 2. Validate status, key hash, and request origin
			origin := r.Header.Get("Origin")
			if err := controlDB.ValidateKeyAndOrigin(t, clinicKey, origin); err != nil {
				switch {
				case errors.Is(err, control.ErrTenantDeleted):
					response.Error(w, http.StatusForbidden, "CLINIC_DELETED", "Clinic has been deleted")
				case errors.Is(err, control.ErrTenantSuspended):
					response.Error(w, http.StatusForbidden, "CLINIC_SUSPENDED", "Clinic access is currently suspended")
				case errors.Is(err, control.ErrInvalidKey):
					response.Error(w, http.StatusUnauthorized, "INVALID_CLINIC_KEY", "The provided clinic key is invalid")
				case errors.Is(err, control.ErrOriginNotAllowed):
					response.Error(w, http.StatusForbidden, "ORIGIN_NOT_ALLOWED", "Request origin is not authorized for this clinic")
				default:
					response.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Clinic authorization failed")
				}
				return
			}

			// 3. Resolve tenant SQLite handle via LRU Cache
			tdb, err := cache.Get(r.Context(), t.Slug)
			if err != nil {
				response.Error(w, http.StatusInternalServerError, "DB_INIT_FAILED", "Failed to initialize clinic database")
				return
			}

			// 4. Attach clinic tenant & DB handle to request context
			ctx := context.WithValue(r.Context(), tenantContextKey, t)
			ctx = context.WithValue(ctx, tenantDBContextKey, tdb)

			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func TenantFromContext(ctx context.Context) (*control.Tenant, bool) {
	t, ok := ctx.Value(tenantContextKey).(*control.Tenant)
	return t, ok
}

func TenantDBFromContext(ctx context.Context) (*tenant.TenantDB, bool) {
	tdb, ok := ctx.Value(tenantDBContextKey).(*tenant.TenantDB)
	return tdb, ok
}

