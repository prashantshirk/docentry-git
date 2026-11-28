package auth

import (
	"testing"
	"time"
)

func TestArgon2idPasswordHashing(t *testing.T) {
	password := "SecretP@ssw0rd123!"

	hash, err := HashPassword(password)
	if err != nil {
		t.Fatalf("failed to hash password: %v", err)
	}

	if hash == "" {
		t.Fatalf("expected non-empty hash")
	}

	// Verify correct password
	match, err := VerifyPassword(password, hash)
	if err != nil {
		t.Fatalf("verify error: %v", err)
	}
	if !match {
		t.Errorf("expected password to match")
	}

	// Verify incorrect password
	match, err = VerifyPassword("WrongPassword!", hash)
	if err != nil {
		t.Fatalf("verify error on wrong password: %v", err)
	}
	if match {
		t.Errorf("expected wrong password not to match")
	}
}

func TestJWTAccessTokenAndClaims(t *testing.T) {
	secret := "test-secret-key-32-bytes-long-123456"
	userID := "usr_123"
	clinicID := "clinic_abc"
	role := "doctor"
	email := "doctor@clinic.com"

	tokenStr, err := GenerateAccessToken(secret, userID, clinicID, role, email)
	if err != nil {
		t.Fatalf("failed to generate access token: %v", err)
	}

	claims, err := ValidateAccessToken(secret, tokenStr)
	if err != nil {
		t.Fatalf("failed to validate token: %v", err)
	}

	if claims.UserID != userID || claims.ClinicID != clinicID || claims.Role != role || claims.Email != email {
		t.Errorf("claims mismatch: got %+v", claims)
	}

	// Tampered token test
	_, err = ValidateAccessToken("different-secret", tokenStr)
	if err == nil {
		t.Errorf("expected validation to fail with wrong secret")
	}
}

func TestLockoutManager(t *testing.T) {
	lm := NewLockoutManager(3, 500*time.Millisecond)
	key := "test_lockout_user"

	// 1st failure
	locked, _ := lm.RecordFailure(key)
	if locked {
		t.Errorf("expected not locked on 1st failure")
	}

	// 2nd failure
	locked, _ = lm.RecordFailure(key)
	if locked {
		t.Errorf("expected not locked on 2nd failure")
	}

	// 3rd failure -> should lock out
	locked, remaining := lm.RecordFailure(key)
	if !locked || remaining <= 0 {
		t.Errorf("expected locked on 3rd failure")
	}

	// Check check method
	isLocked, _ := lm.Check(key)
	if !isLocked {
		t.Errorf("expected Check to report locked")
	}

	// Reset method
	lm.Reset(key)
	isLocked, _ = lm.Check(key)
	if isLocked {
		t.Errorf("expected unlocked after reset")
	}
}

