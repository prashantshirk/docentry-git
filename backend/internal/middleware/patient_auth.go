package middleware

import (
	"context"
	"net/http"
	"strings"

	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/response"
)

type patientContextKey string

const patientClaimsKey patientContextKey = "patient_claims"

func RequirePatientAuth(jwtSecret string) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			t, ok := TenantFromContext(r.Context())
			if !ok {
				response.Error(w, http.StatusBadRequest, "MISSING_TENANT", "Tenant context missing")
				return
			}

			authHeader := r.Header.Get("Authorization")
			if authHeader == "" || !strings.HasPrefix(authHeader, "Bearer ") {
				response.Error(w, http.StatusUnauthorized, "MISSING_PATIENT_TOKEN", "Patient authorization token required")
				return
			}

			tokenStr := strings.TrimPrefix(authHeader, "Bearer ")
			claims, err := auth.ValidatePatientToken(jwtSecret, tokenStr, t.ID)
			if err != nil {
				response.Error(w, http.StatusForbidden, "INVALID_PATIENT_TOKEN", "Invalid or expired patient token")
				return
			}

			ctx := context.WithValue(r.Context(), patientClaimsKey, claims)
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}

func PatientFromContext(ctx context.Context) (*auth.PatientClaims, bool) {
	claims, ok := ctx.Value(patientClaimsKey).(*auth.PatientClaims)
	return claims, ok
}

