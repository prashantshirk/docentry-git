package middleware

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

func setupTestEnvironment(t *testing.T) (*control.DB, *tenant.Cache, string) {
	tempDir, err := os.MkdirTemp("", "clinic-middleware-test-*")
	if err != nil {
		t.Fatalf("create temp dir: %v", err)
	}

	ctrlDB, err := control.Open(filepath.Join(tempDir, "control.db"))
	if err != nil {
		t.Fatalf("open control db: %v", err)
	}

	cache := tenant.NewCache(10, func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	})

	return ctrlDB, cache, tempDir
}

func TestRequireTenantMiddleware(t *testing.T) {
	ctrlDB, cache, tempDir := setupTestEnvironment(t)
	defer os.RemoveAll(tempDir)
	defer ctrlDB.Close()
	defer cache.CloseAll()

	ctx := context.Background()

	// Seed active tenant with specific origin
	_, err := ctrlDB.CreateTenant(ctx, "c_active", "slug-active", "Active Clinic", "key_secret_1", "https://app.clinic.com", "starter")
	if err != nil {
		t.Fatalf("create active tenant: %v", err)
	}

	// Seed suspended tenant
	sus, err := ctrlDB.CreateTenant(ctx, "c_suspended", "slug-suspended", "Suspended Clinic", "key_secret_2", "*", "starter")
	if err != nil {
		t.Fatalf("create suspended tenant: %v", err)
	}
	_, err = ctrlDB.ExecForTest("UPDATE tenants SET status = 'suspended' WHERE id = ?", sus.ID)
	if err != nil {
		t.Fatalf("suspend tenant: %v", err)
	}

	handler := RequireTenant(ctrlDB, cache)(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		tenant, ok := TenantFromContext(r.Context())
		if !ok || tenant == nil {
			t.Errorf("expected tenant in context")
		}
		tdb, ok := TenantDBFromContext(r.Context())
		if !ok || tdb == nil {
			t.Errorf("expected tenant db in context")
		}
		w.WriteHeader(http.StatusOK)
	}))

	tests := []struct {
		name         string
		clinicID     string
		clinicKey    string
		origin       string
		expectedCode int
	}{
		{
			name:         "missing headers",
			clinicID:     "",
			clinicKey:    "",
			expectedCode: http.StatusUnauthorized,
		},
		{
			name:         "clinic not found",
			clinicID:     "c_nonexistent",
			clinicKey:    "some_key",
			expectedCode: http.StatusNotFound,
		},
		{
			name:         "invalid secret key",
			clinicID:     "c_active",
			clinicKey:    "wrong_key",
			expectedCode: http.StatusUnauthorized,
		},
		{
			name:         "unauthorized origin",
			clinicID:     "c_active",
			clinicKey:    "key_secret_1",
			origin:       "https://evil-site.com",
			expectedCode: http.StatusForbidden,
		},
		{
			name:         "suspended clinic",
			clinicID:     "c_suspended",
			clinicKey:    "key_secret_2",
			expectedCode: http.StatusForbidden,
		},
		{
			name:         "valid credentials and origin",
			clinicID:     "c_active",
			clinicKey:    "key_secret_1",
			origin:       "https://app.clinic.com",
			expectedCode: http.StatusOK,
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			req := httptest.NewRequest("GET", "/api/clinic/ping", nil)
			if tt.clinicID != "" {
				req.Header.Set("X-Clinic-Id", tt.clinicID)
			}
			if tt.clinicKey != "" {
				req.Header.Set("X-Clinic-Key", tt.clinicKey)
			}
			if tt.origin != "" {
				req.Header.Set("Origin", tt.origin)
			}

			rr := httptest.NewRecorder()
			handler.ServeHTTP(rr, req)

			if rr.Code != tt.expectedCode {
				t.Errorf("expected status %d, got %d, body: %s", tt.expectedCode, rr.Code, rr.Body.String())
			}
		})
	}
}

