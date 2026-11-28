package middleware_test

import (
	"context"
	"database/sql"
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

func TestCrossClinicTokenIsolation(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-isolation-test-*")
	if err != nil {
		t.Fatalf("create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	jwtSecret := "test-isolation-jwt-secret-key-12345"
	ctx := context.Background()

	// 1. Setup Control DB
	ctrlDB, err := control.Open(filepath.Join(tempDir, "control.db"))
	if err != nil {
		t.Fatalf("open control db: %v", err)
	}
	defer ctrlDB.Close()

	// 2. Setup Tenant Cache
	cache := tenant.NewCache(10, func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	})
	defer cache.CloseAll()

	// 3. Register Clinic A and Clinic B
	clinicA, err := ctrlDB.CreateTenant(ctx, "clinic_a", "tenant-a", "Clinic Alpha", "key_alpha_123", "*", "pro")
	if err != nil {
		t.Fatalf("create clinic a: %v", err)
	}
	clinicB, err := ctrlDB.CreateTenant(ctx, "clinic_b", "tenant-b", "Clinic Beta", "key_beta_456", "*", "pro")
	if err != nil {
		t.Fatalf("create clinic b: %v", err)
	}

	// 4. Seed Owner in Clinic A
	tdbA, err := cache.Get(ctx, clinicA.Slug)
	if err != nil {
		t.Fatalf("get clinic A db: %v", err)
	}
	hashA, _ := auth.HashPassword("PassA123!")
	err = tdbA.Write(ctx, func(db *sql.DB) error {
		_, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES ('usr_a_owner', 'Dr. Alpha', 'owner@alpha.com', ?, 'owner')`, hashA)
		return err
	})
	if err != nil {
		t.Fatalf("seed owner in clinic A: %v", err)
	}

	// 5. Seed Doctor in Clinic B
	tdbB, err := cache.Get(ctx, clinicB.Slug)
	if err != nil {
		t.Fatalf("get clinic B db: %v", err)
	}
	hashB, _ := auth.HashPassword("PassB123!")
	err = tdbB.Write(ctx, func(db *sql.DB) error {
		_, err := db.Exec(`INSERT INTO users (id, name, email, password_hash, role) VALUES ('usr_b_doc', 'Dr. Beta', 'doc@beta.com', ?, 'doctor')`, hashB)
		return err
	})
	if err != nil {
		t.Fatalf("seed doctor in clinic B: %v", err)
	}

	// 6. Setup Router with Full Middleware Stack
	userHandler := handler.NewUserHandler()
	r := chi.NewRouter()

	r.Group(func(cr chi.Router) {
		cr.Use(middleware.RequireTenant(ctrlDB, cache))
		cr.Group(func(ar chi.Router) {
			ar.Use(middleware.RequireAuth(jwtSecret))
			ar.Use(middleware.RequireRole("owner"))
			ar.Get("/api/clinic/users", userHandler.List)
		})
	})

	// 7. Issue Valid JWT for Clinic A Owner
	tokenClinicA, err := auth.GenerateAccessToken(jwtSecret, "usr_a_owner", clinicA.ID, "owner", "owner@alpha.com")
	if err != nil {
		t.Fatalf("generate token: %v", err)
	}

	// Test 1: Clinic A Owner reads Clinic A -> Should SUCCEED (200 OK)
	reqA := httptest.NewRequest("GET", "/api/clinic/users", nil)
	reqA.Header.Set("X-Clinic-Id", clinicA.ID)
	reqA.Header.Set("X-Clinic-Key", "key_alpha_123")
	reqA.Header.Set("Authorization", "Bearer "+tokenClinicA)
	recA := httptest.NewRecorder()
	r.ServeHTTP(recA, reqA)

	if recA.Code != http.StatusOK {
		t.Errorf("expected 200 OK for Clinic A reading Clinic A, got %d (body: %s)", recA.Code, recA.Body.String())
	}

	// Test 2: Token from Clinic A sent to Clinic B -> MUST FAIL with 403 Forbidden (TOKEN_CLINIC_MISMATCH)
	reqCross := httptest.NewRequest("GET", "/api/clinic/users", nil)
	reqCross.Header.Set("X-Clinic-Id", clinicB.ID)
	reqCross.Header.Set("X-Clinic-Key", "key_beta_456")
	reqCross.Header.Set("Authorization", "Bearer "+tokenClinicA) // Using Clinic A's token!
	recCross := httptest.NewRecorder()
	r.ServeHTTP(recCross, reqCross)

	if recCross.Code != http.StatusForbidden {
		t.Errorf("CRITICAL SECURITY FAILURE: Token from Clinic A was NOT rejected by Clinic B! Got code %d", recCross.Code)
	}

	// Test 3: Doctor role from Clinic B attempts owner action -> MUST FAIL with 403 Forbidden
	tokenDoctorB, _ := auth.GenerateAccessToken(jwtSecret, "usr_b_doc", clinicB.ID, "doctor", "doc@beta.com")
	reqDoc := httptest.NewRequest("GET", "/api/clinic/users", nil)
	reqDoc.Header.Set("X-Clinic-Id", clinicB.ID)
	reqDoc.Header.Set("X-Clinic-Key", "key_beta_456")
	reqDoc.Header.Set("Authorization", "Bearer "+tokenDoctorB)
	recDoc := httptest.NewRecorder()
	r.ServeHTTP(recDoc, reqDoc)

	if recDoc.Code != http.StatusForbidden {
		t.Errorf("expected 403 FORBIDDEN for non-owner, got %d", recDoc.Code)
	}
}
