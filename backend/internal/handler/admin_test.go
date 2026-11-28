package handler_test

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/prashantshirk/docentry-git/backend/internal/auth"
	"github.com/prashantshirk/docentry-git/backend/internal/control"
	"github.com/prashantshirk/docentry-git/backend/internal/handler"
	"github.com/prashantshirk/docentry-git/backend/internal/middleware"
	"github.com/prashantshirk/docentry-git/backend/internal/tenant"
)

func setupAdminTestEnv(t *testing.T) (*control.DB, *tenant.Cache, string, string) {
	t.Helper()
	tempDir := t.TempDir()
	_ = os.MkdirAll(filepath.Join(tempDir, "tenants"), 0755)
	controlPath := filepath.Join(tempDir, "control.db")

	ctrl, err := control.Open(controlPath)
	if err != nil {
		t.Fatalf("failed to open control db: %v", err)
	}

	cache := tenant.NewCache(4, func(slug string) string {
		return filepath.Join(tempDir, "tenants", slug+".db")
	})

	jwtSecret := "super-secure-admin-test-jwt-secret-key-32b"
	return ctrl, cache, jwtSecret, tempDir
}

func buildAdminRouter(ctrl *control.DB, cache *tenant.Cache, jwtSecret, baseDir string) *chi.Mux {
	r := chi.NewRouter()
	adminHandler := handler.NewAdminHandler(ctrl, cache, jwtSecret, baseDir)

	r.Post("/admin/auth/login", adminHandler.Login)
	r.Group(func(ar chi.Router) {
		ar.Use(middleware.RequireAdminAuth(jwtSecret))

		ar.Get("/admin/clinics", adminHandler.ListClinics)
		ar.Post("/admin/clinics", adminHandler.CreateClinic)
		ar.Get("/admin/clinics/{id}", adminHandler.GetClinic)
		ar.Patch("/admin/clinics/{id}", adminHandler.UpdateClinic)
		ar.Post("/admin/clinics/{id}/rotate-key", adminHandler.RotateKey)
		ar.Post("/admin/clinics/{id}/suspend", func(w http.ResponseWriter, r *http.Request) {
			adminHandler.SetStatus(w, r, "suspended")
		})
		ar.Post("/admin/clinics/{id}/resume", func(w http.ResponseWriter, r *http.Request) {
			adminHandler.SetStatus(w, r, "active")
		})
		ar.Post("/admin/clinics/{id}/reset-owner-password", adminHandler.ResetOwnerPassword)
		ar.Get("/admin/clinics/{id}/backup", adminHandler.DownloadBackup)
		ar.Delete("/admin/clinics/{id}", adminHandler.DeleteClinic)
	})

	// Also add tenant route for isolation test
	r.Group(func(cr chi.Router) {
		cr.Use(middleware.RequireTenant(ctrl, cache))
		cr.Group(func(ar chi.Router) {
			ar.Use(middleware.RequireAuth(jwtSecret))
			ar.Get("/api/clinic/ping", func(w http.ResponseWriter, r *http.Request) {
				w.WriteHeader(http.StatusOK)
				_, _ = w.Write([]byte(`{"ping":"pong"}`))
			})
		})
	})

	return r
}

func TestAdminLifecycleAndClinicProvisioning(t *testing.T) {
	ctrl, cache, secret, baseDir := setupAdminTestEnv(t)
	defer ctrl.Close()
	defer cache.CloseAll()

	r := buildAdminRouter(ctrl, cache, secret, baseDir)

	// 1. Create Super-Admin in Control DB
	adminPass := "SuperSecretAdmin123!"
	hash, err := auth.HashPassword(adminPass)
	if err != nil {
		t.Fatalf("hash password failed: %v", err)
	}

	_, err = ctrl.CreateAdminUser(context.Background(), "superadmin@crm.internal", hash)
	if err != nil {
		t.Fatalf("create admin user failed: %v", err)
	}

	// 2. Admin Login
	loginBody, _ := json.Marshal(map[string]string{
		"email":    "superadmin@crm.internal",
		"password": adminPass,
	})
	req := httptest.NewRequest("POST", "/admin/auth/login", bytes.NewReader(loginBody))
	req.Header.Set("Content-Type", "application/json")
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected admin login 200, got %d: %s", w.Code, w.Body.String())
	}

	var loginResp struct {
		AccessToken string `json:"access_token"`
	}
	_ = json.NewDecoder(w.Body).Decode(&loginResp)
	adminToken := loginResp.AccessToken
	if adminToken == "" {
		t.Fatal("expected non-empty admin access token")
	}

	// 3. Provision New Clinic via POST /admin/clinics
	clinicPayload, _ := json.Marshal(map[string]string{
		"slug":            "apex-care",
		"name":            "Apex Care Clinic",
		"allowed_origins": "https://apexcare.com",
		"plan":            "pro",
		"owner_name":      "Dr. Gregory House",
		"owner_email":     "house@apexcare.com",
	})

	req = httptest.NewRequest("POST", "/admin/clinics", bytes.NewReader(clinicPayload))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusCreated {
		t.Fatalf("expected 201 Created for clinic creation, got %d: %s", w.Code, w.Body.String())
	}

	var provResp struct {
		Clinic struct {
			ID   string `json:"id"`
			Slug string `json:"slug"`
		} `json:"clinic"`
		PublishableKey string `json:"publishable_key"`
		Owner          struct {
			Email           string `json:"email"`
			OneTimePassword string `json:"one_time_password"`
		} `json:"owner"`
		VercelEnv string `json:"vercel_env"`
	}
	_ = json.NewDecoder(w.Body).Decode(&provResp)

	if provResp.Clinic.ID == "" || provResp.PublishableKey == "" || provResp.Owner.OneTimePassword == "" {
		t.Fatalf("missing provisioning secrets in response: %+v", provResp)
	}
	if provResp.VercelEnv == "" {
		t.Fatal("expected Vercel env block in response")
	}

	// Verify SQLite file was created on disk
	dbPath := filepath.Join(baseDir, "tenants", "apex-care.db")
	if _, err := os.Stat(dbPath); os.IsNotExist(err) {
		t.Fatalf("expected tenant db file %s to exist on disk", dbPath)
	}

	// 4. List Clinics with DB Size & Activity
	req = httptest.NewRequest("GET", "/admin/clinics", nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 listing clinics, got %d", w.Code)
	}

	var listResp []map[string]any
	_ = json.NewDecoder(w.Body).Decode(&listResp)
	if len(listResp) != 1 {
		t.Fatalf("expected 1 clinic, got %d", len(listResp))
	}
	if listResp[0]["slug"] != "apex-care" {
		t.Fatalf("expected clinic slug apex-care, got %v", listResp[0]["slug"])
	}

	// 5. Rotate Key
	req = httptest.NewRequest("POST", fmt.Sprintf("/admin/clinics/%s/rotate-key", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 rotating key, got %d: %s", w.Code, w.Body.String())
	}
	var rotResp struct {
		PublishableKey string `json:"publishable_key"`
	}
	_ = json.NewDecoder(w.Body).Decode(&rotResp)
	if rotResp.PublishableKey == provResp.PublishableKey {
		t.Fatal("expected new publishable key after rotation")
	}

	// 6. Suspend & Resume Clinic
	req = httptest.NewRequest("POST", fmt.Sprintf("/admin/clinics/%s/suspend", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 suspending clinic, got %d", w.Code)
	}

	// Verify clinic cannot ping while suspended
	pingReq := httptest.NewRequest("GET", "/api/clinic/ping", nil)
	pingReq.Header.Set("X-Clinic-Id", provResp.Clinic.ID)
	pingReq.Header.Set("X-Clinic-Key", rotResp.PublishableKey)
	pingReq.Header.Set("Authorization", "Bearer dummy")
	w = httptest.NewRecorder()
	r.ServeHTTP(w, pingReq)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for suspended clinic ping, got %d", w.Code)
	}

	// Resume clinic
	req = httptest.NewRequest("POST", fmt.Sprintf("/admin/clinics/%s/resume", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 resuming clinic, got %d", w.Code)
	}

	// 7. Reset Owner Password
	req = httptest.NewRequest("POST", fmt.Sprintf("/admin/clinics/%s/reset-owner-password", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 resetting owner password, got %d: %s", w.Code, w.Body.String())
	}
	var resetResp struct {
		NewPass string `json:"new_owner_password"`
	}
	_ = json.NewDecoder(w.Body).Decode(&resetResp)
	if resetResp.NewPass == "" {
		t.Fatal("expected generated new owner password")
	}

	// 8. Download Backup
	req = httptest.NewRequest("GET", fmt.Sprintf("/admin/clinics/%s/backup", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 downloading backup, got %d: %s", w.Code, w.Body.String())
	}
	backupBytes, _ := io.ReadAll(w.Body)
	if len(backupBytes) < 16 || !bytes.HasPrefix(backupBytes, []byte("SQLite format 3\000")) {
		t.Fatalf("expected valid SQLite header in backup download, got %q", string(backupBytes[:16]))
	}

	// 9. Soft-Delete Clinic
	req = httptest.NewRequest("DELETE", fmt.Sprintf("/admin/clinics/%s", provResp.Clinic.ID), nil)
	req.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("expected 200 soft-deleting clinic, got %d: %s", w.Code, w.Body.String())
	}

	// Ping should now fail with deleted
	w = httptest.NewRecorder()
	r.ServeHTTP(w, pingReq)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 Forbidden for deleted clinic ping, got %d", w.Code)
	}
}

func TestAudienceIsolationBetweenAdminAndClinic(t *testing.T) {
	ctrl, cache, secret, baseDir := setupAdminTestEnv(t)
	defer ctrl.Close()
	defer cache.CloseAll()

	r := buildAdminRouter(ctrl, cache, secret, baseDir)

	// Create clinic in control DB
	clinic, err := ctrl.CreateTenant(context.Background(), "cli_test_iso", "test-iso", "Test Clinic", "rawkey123", "*", "pro")
	if err != nil {
		t.Fatalf("create clinic: %v", err)
	}

	// Generate regular clinic access token (audience: clinic-crm-access)
	clinicToken, err := auth.GenerateAccessToken(secret, "usr_123", clinic.ID, "doctor", "doctor@test.com")
	if err != nil {
		t.Fatalf("generate clinic token: %v", err)
	}

	// Generate super-admin token (audience: clinic-crm-admin)
	adminToken, err := auth.GenerateAdminToken(secret, "adm_999", "admin@crm.internal")
	if err != nil {
		t.Fatalf("generate admin token: %v", err)
	}

	// TEST 1: Clinic token hitting admin endpoint MUST fail with 403
	req := httptest.NewRequest("GET", "/admin/clinics", nil)
	req.Header.Set("Authorization", "Bearer "+clinicToken)
	w := httptest.NewRecorder()
	r.ServeHTTP(w, req)
	if w.Code != http.StatusForbidden {
		t.Fatalf("expected 403 when clinic token accesses /admin/clinics, got %d: %s", w.Code, w.Body.String())
	}

	// TEST 2: Admin token hitting clinic endpoint MUST fail with 401
	pingReq := httptest.NewRequest("GET", "/api/clinic/ping", nil)
	pingReq.Header.Set("X-Clinic-Id", clinic.ID)
	pingReq.Header.Set("X-Clinic-Key", "rawkey123")
	pingReq.Header.Set("Authorization", "Bearer "+adminToken)
	w = httptest.NewRecorder()
	r.ServeHTTP(w, pingReq)
	if w.Code != http.StatusUnauthorized {
		t.Fatalf("expected 401 when admin token accesses clinic endpoint, got %d: %s", w.Code, w.Body.String())
	}
}
