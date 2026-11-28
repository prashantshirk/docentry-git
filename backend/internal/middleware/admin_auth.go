package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type adminContextKey string

const adminClaimsKey adminContextKey = "super_admin_claims"

func RequireAdminAuth(jwtSecret string) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			authHeader := r.Header.Get("Authorization")
			if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
				response.Error(w, http.StatusUnauthorized, "MISSING_ADMIN_TOKEN", "Super-admin authorization token required")
				return
			}

			tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
			claims, err := auth.ValidateAdminToken(jwtSecret, tokenStr)
			if err != nil {
				response.Error(w, http.StatusForbidden, "INVALID_ADMIN_TOKEN", "Invalid, expired, or non-admin token")
				return
			}

			ctx := context.WithValue(r.Context(), adminClaimsKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func AdminFromContext(ctx context.Context) (*auth.AdminClaims, bool) {
	claims, ok := ctx.Value(adminClaimsKey).(*auth.AdminClaims)
	return claims, ok
}

