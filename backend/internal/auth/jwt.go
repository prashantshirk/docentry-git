package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/golang-jwt/jwt/v5"
)

var (
	ErrInvalidToken      = errors.New("invalid or expired token")
	ErrAudienceMismatch  = errors.New("token audience mismatch")
)

const (
	RefreshCookieName = "clinic_refresh_token"
	AdminAudience     = "clinic-crm-admin"
	ClinicAudience    = "clinic-crm-tenant"
	PatientAudience   = "clinic-crm-patient"
)

type Claims struct {
	UserID   string `json:"uid"`
	ClinicID string `json:"cid"`
	Role     string `json:"rol"`
	Email    string `json:"eml"`
	jwt.RegisteredClaims
}

type PatientClaims struct {
	PatientID   string `json:"pid"`
	ClinicID    string `json:"cid"`
	Phone       string `json:"phn"`
	PatientName string `json:"pnm"`
	jwt.RegisteredClaims
}

type AdminClaims struct {
	AdminID string `json:"adm_id"`
	Email   string `json:"eml"`
	Role    string `json:"rol"`
	jwt.RegisteredClaims
}

func GenerateAccessToken(secret string, userID, clinicID, role, email string) (string, error) {
	now := time.Now().UTC()
	claims := Claims{
		UserID:   userID,
		ClinicID: clinicID,
		Role:     role,
		Email:    email,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   userID,
			Issuer:    "clinic-crm",
			Audience:  jwt.ClaimStrings{ClinicAudience},
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(7 * 24 * time.Hour)),
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

func ValidateAccessToken(secret, tokenStr string) (*Claims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &Claims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return []byte(secret), nil
	})

	if err != nil {
		return nil, ErrInvalidToken
	}

	if claims, ok := token.Claims.(*Claims); ok && token.Valid {
		// Reject tokens that have admin audience
		for _, aud := range claims.Audience {
			if aud == AdminAudience {
				return nil, ErrAudienceMismatch
			}
		}
		return claims, nil
	}

	return nil, ErrInvalidToken
}

// Admin Token Generation with Dedicated Audience
func GenerateAdminToken(secret string, adminID, email string) (string, error) {
	now := time.Now().UTC()
	claims := AdminClaims{
		AdminID: adminID,
		Email:   email,
		Role:    "super_admin",
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   adminID,
			Issuer:    "clinic-crm",
			Audience:  jwt.ClaimStrings{AdminAudience},
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(8 * time.Hour)), // 8 hours for admin session
		},
	}

	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

func ValidateAdminToken(secret, tokenStr string) (*AdminClaims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &AdminClaims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return []byte(secret), nil
	})

	if err != nil {
		return nil, ErrInvalidToken
	}

	if claims, ok := token.Claims.(*AdminClaims); ok && token.Valid {
		// Verify Admin Audience MUST be present
		hasAdminAud := false
		for _, aud := range claims.Audience {
			if aud == AdminAudience {
				hasAdminAud = true
				break
			}
		}
		if !hasAdminAud {
			return nil, ErrAudienceMismatch
		}
		return claims, nil
	}

	return nil, ErrInvalidToken
}

func GeneratePatientToken(secret, patientID, clinicID, phone, name string) (string, error) {
	now := time.Now().UTC()
	claims := PatientClaims{
		PatientID:   patientID,
		ClinicID:    clinicID,
		Phone:       phone,
		PatientName: name,
		RegisteredClaims: jwt.RegisteredClaims{
			Subject:   patientID,
			Issuer:    "clinic-crm",
			Audience:  jwt.ClaimStrings{PatientAudience},
			IssuedAt:  jwt.NewNumericDate(now),
			ExpiresAt: jwt.NewNumericDate(now.Add(3650 * 24 * time.Hour)),
		},
	}
	token := jwt.NewWithClaims(jwt.SigningMethodHS256, claims)
	return token.SignedString([]byte(secret))
}

func ValidatePatientToken(secret, tokenStr, expectedClinicID string) (*PatientClaims, error) {
	token, err := jwt.ParseWithClaims(tokenStr, &PatientClaims{}, func(t *jwt.Token) (interface{}, error) {
		if _, ok := t.Method.(*jwt.SigningMethodHMAC); !ok {
			return nil, fmt.Errorf("unexpected signing method: %v", t.Header["alg"])
		}
		return []byte(secret), nil
	})

	if err != nil {
		return nil, ErrInvalidToken
	}

	if claims, ok := token.Claims.(*PatientClaims); ok && token.Valid {
		hasAud := false
		for _, aud := range claims.Audience {
			if aud == PatientAudience {
				hasAud = true
				break
			}
		}
		if !hasAud || (expectedClinicID != "" && claims.ClinicID != expectedClinicID) {
			return nil, ErrAudienceMismatch
		}
		return claims, nil
	}

	return nil, ErrInvalidToken
}

func GenerateRefreshToken() (string, string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", "", fmt.Errorf("read random: %w", err)
	}
	plain := hex.EncodeToString(b)
	sum := sha256.Sum256([]byte(plain))
	hash := hex.EncodeToString(sum[:])
	return plain, hash, nil
}

func HashRefreshToken(plain string) string {
	sum := sha256.Sum256([]byte(plain))
	return hex.EncodeToString(sum[:])
}

func SetRefreshTokenCookie(w http.ResponseWriter, token string, isProd bool) {
	sameSite := http.SameSiteLaxMode
	if isProd {
		sameSite = http.SameSiteNoneMode
	}
	http.SetCookie(w, &http.Cookie{
		Name:     RefreshCookieName,
		Value:    token,
		Path:     "/api/clinic/auth",
		Expires:  time.Now().Add(7 * 24 * time.Hour),
		HttpOnly: true,
		Secure:   isProd,
		SameSite: sameSite,
	})
}

func ClearRefreshTokenCookie(w http.ResponseWriter, isProd bool) {
	http.SetCookie(w, &http.Cookie{
		Name:     RefreshCookieName,
		Value:    "",
		Path:     "/api/clinic/auth",
		Expires:  time.Unix(0, 0),
		MaxAge:   -1,
		HttpOnly: true,
		Secure:   isProd,
		SameSite: http.SameSiteLaxMode,
	})
}
