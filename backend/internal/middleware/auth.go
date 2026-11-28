package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type userContextKey string

const userClaimsKey userContextKey = "clinic_user_claims"

func RequireAuth(jwtSecret string) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := r.Header.Get("Authorization")
			if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
				response.Error(w, http.StatusUnauthorized, "MISSING_TOKEN", "Bearer authorization token required")
				return
			}

			tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
			claims, err := auth.ValidateAccessToken(jwtSecret, tokenStr)
			if err != nil {
				response.Error(w, http.StatusUnauthorized, "INVALID_TOKEN", "The token is invalid or expired")
				return
			}

			// Validate Tenant Isolation: Token's ClinicID MUST match the tenant bound in context!
			tenant, ok := TenantFromContext(r.Context())
			if !ok || tenant == nil {
				response.Error(w, http.StatusInternalServerError, "TENANT_CONTEXT_MISSING", "Tenant context missing")
				return
			}

			if claims.ClinicID != tenant.ID {
				response.Error(w, http.StatusForbidden, "TOKEN_CLINIC_MISMATCH", "Token was issued for another clinic")
				return
			}

			ctx := context.WithValue(r.Context(), userClaimsKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func RequireRole(allowedRoles ...string) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			claims, ok := UserFromContext(r.Context())
			if !ok || claims == nil {
				response.Error(w, http.StatusUnauthorized, "UNAUTHORIZED", "Authentication required")
				return
			}

			authorized := false
			for _, role := range allowedRoles {
				if claims.Role == role {
					authorized = true
					break
				}
			}

			if !authorized {
				response.Error(w, http.StatusForbidden, "FORBIDDEN", "Insufficient permissions for this action")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func UserFromContext(ctx context.Context) (*auth.Claims, bool) {
	claims, ok := ctx.Value(userClaimsKey).(*auth.Claims)
	return claims, ok
}

