package config

import (
	"os"
	"path/filepath"
	"strconv"
)

type Config struct {
	Port           string
	Env            string
	DataDir        string
	JWTSecret      string
	MaxOpenTenants int
	RateLimitRPS   float64
	RateLimitBurst int
}

func Load() *Config {
	port := getEnv("PORT", "8080")
	env := getEnv("ENV", "development")
	dataDir := getEnv("DATA_DIR", "./data")

	maxTenants := 16
	if v := os.Getenv("MAX_OPEN_TENANTS"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			maxTenants = n
		}
	}

	rps := 20.0
	if v := os.Getenv("RATE_LIMIT_RPS"); v != "" {
		if f, err := strconv.ParseFloat(v, 64); err == nil && f > 0 {
			rps = f
		}
	}

	burst := 40
	if v := os.Getenv("RATE_LIMIT_BURST"); v != "" {
		if n, err := strconv.Atoi(v); err == nil && n > 0 {
			burst = n
		}
	}

	jwtSecret := getEnv("JWT_SECRET", "super-secret-clinic-dev-key-change-in-prod-1234567890")

	// Ensure directories exist
	tenantsDir := filepath.Join(dataDir, "tenants")
	_ = os.MkdirAll(tenantsDir, 0700)

	return &Config{
		Port:           port,
		Env:            env,
		DataDir:        dataDir,
		JWTSecret:      jwtSecret,
		MaxOpenTenants: maxTenants,
		RateLimitRPS:   rps,
		RateLimitBurst: burst,
	}
}

func (c *Config) ControlDBPath() string {
	return filepath.Join(c.DataDir, "control.db")
}

func (c *Config) TenantDBPath(slug string) string {
	return filepath.Join(c.DataDir, "tenants", slug+".db")
}

func getEnv(key, fallback string) string {
	if val := os.Getenv(key); val != "" {
		return val
	}
	return fallback
}

