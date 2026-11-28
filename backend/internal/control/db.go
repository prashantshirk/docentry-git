package control

import (
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"strings"
	"time"

	_ "modernc.org/sqlite"
)

var (
	ErrTenantNotFound   = errors.New("tenant not found")
	ErrTenantSuspended  = errors.New("tenant is suspended")
	ErrTenantDeleted    = errors.New("tenant has been deleted")
	ErrInvalidKey       = errors.New("invalid publishable key")
	ErrOriginNotAllowed = errors.New("origin not allowed")
	ErrAdminNotFound    = errors.New("admin user not found")
)

type Tenant struct {
	ID                 string     `json:"id"`
	Slug               string     `json:"slug"`
	Name               string     `json:"name"`
	PublishableKeyHash string     `json:"-"`
	AllowedOrigins     string     `json:"allowed_origins"`
	Status             string     `json:"status"` // active, suspended, deleted
	Plan               string     `json:"plan"`   // starter, pro, enterprise
	CreatedAt          time.Time  `json:"created_at"`
	DeletedAt          *time.Time `json:"deleted_at,omitempty"`
}

type AdminUser struct {
	ID           string    `json:"id"`
	Email        string    `json:"email"`
	PasswordHash string    `json:"-"`
	Role         string    `json:"role"` // super_admin, support
	CreatedAt    time.Time `json:"created_at"`
}

type DB struct {
	db *sql.DB
}

func Open(dbPath string) (*DB, error) {
	dsn := fmt.Sprintf("%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)&_pragma=foreign_keys(ON)", dbPath)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open control db: %w", err)
	}

	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxLifetime(30 * time.Minute)

	c := &DB{db: db}
	if err := c.initSchema(); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("init control schema: %w", err)
	}

	return c, nil
}

func (c *DB) Close() error {
	return c.db.Close()
}

func (c *DB) DB() *sql.DB {
	return c.db
}

func (c *DB) ExecForTest(query string, args ...any) (sql.Result, error) {
	return c.db.Exec(query, args...)
}

func (c *DB) initSchema() error {
	schema := `
	CREATE TABLE IF NOT EXISTS tenants (
		id TEXT PRIMARY KEY,
		slug TEXT UNIQUE NOT NULL,
		name TEXT NOT NULL,
		publishable_key_hash TEXT NOT NULL,
		allowed_origins TEXT NOT NULL,
		status TEXT NOT NULL DEFAULT 'active',
		plan TEXT NOT NULL DEFAULT 'starter',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
		deleted_at DATETIME
	);

	CREATE INDEX IF NOT EXISTS idx_tenants_slug ON tenants(slug);
	CREATE INDEX IF NOT EXISTS idx_tenants_status ON tenants(status);

	CREATE TABLE IF NOT EXISTS admin_users (
		id TEXT PRIMARY KEY,
		email TEXT UNIQUE NOT NULL,
		password_hash TEXT NOT NULL,
		role TEXT NOT NULL DEFAULT 'super_admin',
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE TABLE IF NOT EXISTS admin_audit_log (
		id TEXT PRIMARY KEY,
		admin_id TEXT NOT NULL,
		action TEXT NOT NULL,
		target_type TEXT NOT NULL,
		target_id TEXT NOT NULL,
		details TEXT,
		ip_address TEXT,
		created_at DATETIME DEFAULT CURRENT_TIMESTAMP
	);

	CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_log(created_at DESC);
	`
	_, err := c.db.Exec(schema)
	return err
}

func HashKey(rawKey string) string {
	sum := sha256.Sum256([]byte(strings.TrimSpace(rawKey)))
	return hex.EncodeToString(sum[:])
}

// 1. TENANT OPERATIONS
func (c *DB) CreateTenant(ctx context.Context, id, slug, name, rawKey, allowedOrigins, plan string) (*Tenant, error) {
	keyHash := HashKey(rawKey)
	query := `
	INSERT INTO tenants (id, slug, name, publishable_key_hash, allowed_origins, status, plan)
	VALUES (?, ?, ?, ?, ?, 'active', ?)
	`
	_, err := c.db.ExecContext(ctx, query, id, slug, name, keyHash, allowedOrigins, plan)
	if err != nil {
		return nil, fmt.Errorf("insert tenant: %w", err)
	}

	return c.GetTenantByID(ctx, id)
}

func (c *DB) GetTenantByID(ctx context.Context, id string) (*Tenant, error) {
	query := `
	SELECT id, slug, name, publishable_key_hash, allowed_origins, status, plan, created_at, deleted_at
	FROM tenants WHERE id = ?
	`
	return c.scanTenant(c.db.QueryRowContext(ctx, query, id))
}

func (c *DB) GetTenantBySlug(ctx context.Context, slug string) (*Tenant, error) {
	query := `
	SELECT id, slug, name, publishable_key_hash, allowed_origins, status, plan, created_at, deleted_at
	FROM tenants WHERE slug = ?
	`
	return c.scanTenant(c.db.QueryRowContext(ctx, query, slug))
}

func (c *DB) scanTenant(row *sql.Row) (*Tenant, error) {
	var t Tenant
	var createdAtStr string
	var deletedAtStr sql.NullString
	err := row.Scan(&t.ID, &t.Slug, &t.Name, &t.PublishableKeyHash, &t.AllowedOrigins, &t.Status, &t.Plan, &createdAtStr, &deletedAtStr)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrTenantNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("scan tenant: %w", err)
	}

	t.CreatedAt, _ = time.Parse("2006-01-02 15:04:05", createdAtStr)
	if deletedAtStr.Valid && deletedAtStr.String != "" {
		del, err := time.Parse("2006-01-02 15:04:05", deletedAtStr.String)
		if err == nil {
			t.DeletedAt = &del
		}
	}
	return &t, nil
}

func (c *DB) ListTenants(ctx context.Context, includeDeleted bool) ([]Tenant, error) {
	query := `
	SELECT id, slug, name, publishable_key_hash, allowed_origins, status, plan, created_at, deleted_at
	FROM tenants
	`
	if !includeDeleted {
		query += " WHERE deleted_at IS NULL "
	}
	query += " ORDER BY created_at DESC "

	rows, err := c.db.QueryContext(ctx, query)
	if err != nil {
		return nil, fmt.Errorf("list tenants: %w", err)
	}
	defer rows.Close()

	tenants := make([]Tenant, 0)
	for rows.Next() {
		var t Tenant
		var createdAtStr string
		var deletedAtStr sql.NullString
		if err := rows.Scan(&t.ID, &t.Slug, &t.Name, &t.PublishableKeyHash, &t.AllowedOrigins, &t.Status, &t.Plan, &createdAtStr, &deletedAtStr); err == nil {
			t.CreatedAt, _ = time.Parse("2006-01-02 15:04:05", createdAtStr)
			if deletedAtStr.Valid && deletedAtStr.String != "" {
				del, err := time.Parse("2006-01-02 15:04:05", deletedAtStr.String)
				if err == nil {
					t.DeletedAt = &del
				}
			}
			tenants = append(tenants, t)
		}
	}
	return tenants, nil
}

func (c *DB) UpdateTenant(ctx context.Context, id, name, allowedOrigins, plan string) error {
	query := `
	UPDATE tenants SET
		name = COALESCE(NULLIF(?, ''), name),
		allowed_origins = COALESCE(NULLIF(?, ''), allowed_origins),
		plan = COALESCE(NULLIF(?, ''), plan)
	WHERE id = ?
	`
	_, err := c.db.ExecContext(ctx, query, name, allowedOrigins, plan, id)
	return err
}

func (c *DB) RotateTenantKey(ctx context.Context, id, newKeyHash string) error {
	query := `UPDATE tenants SET publishable_key_hash = ? WHERE id = ?`
	_, err := c.db.ExecContext(ctx, query, newKeyHash, id)
	return err
}

func (c *DB) SetTenantStatus(ctx context.Context, id, status string) error {
	query := `UPDATE tenants SET status = ? WHERE id = ?`
	_, err := c.db.ExecContext(ctx, query, status, id)
	return err
}

func (c *DB) SoftDeleteTenant(ctx context.Context, id string) error {
	query := `UPDATE tenants SET status = 'deleted', deleted_at = CURRENT_TIMESTAMP WHERE id = ?`
	_, err := c.db.ExecContext(ctx, query, id)
	return err
}

func (c *DB) HardDeleteTenant(ctx context.Context, id string) error {
	query := `DELETE FROM tenants WHERE id = ?`
	_, err := c.db.ExecContext(ctx, query, id)
	return err
}

func (c *DB) ValidateKeyAndOrigin(t *Tenant, rawKey, origin string) error {
	if t.Status == "deleted" || t.DeletedAt != nil {
		return ErrTenantDeleted
	}
	if t.Status != "active" {
		return ErrTenantSuspended
	}

	expectedHash := HashKey(rawKey)
	if t.PublishableKeyHash != expectedHash {
		return ErrInvalidKey
	}

	if origin != "" && strings.TrimSpace(t.AllowedOrigins) != "*" {
		normOrigin := strings.TrimRight(strings.TrimSpace(origin), "/")
		allowed := false
		for _, o := range strings.Split(t.AllowedOrigins, ",") {
			normAllowed := strings.TrimRight(strings.TrimSpace(o), "/")
			if normAllowed == "*" || strings.EqualFold(normAllowed, normOrigin) {
				allowed = true
				break
			}
		}
		if !allowed {
			return ErrOriginNotAllowed
		}
	}

	return nil
}

// 2. ADMIN USER & AUDIT OPERATIONS
func (c *DB) CreateAdminUser(ctx context.Context, email, passwordHash string) (*AdminUser, error) {
	id := fmt.Sprintf("adm_%d", time.Now().UnixNano())
	query := `INSERT INTO admin_users (id, email, password_hash, role) VALUES (?, ?, ?, 'super_admin')`
	_, err := c.db.ExecContext(ctx, query, id, email, passwordHash)
	if err != nil {
		return nil, fmt.Errorf("create admin: %w", err)
	}

	return &AdminUser{
		ID:        id,
		Email:     email,
		Role:      "super_admin",
		CreatedAt: time.Now(),
	}, nil
}

func (c *DB) GetAdminUserByEmail(ctx context.Context, email string) (*AdminUser, error) {
	query := `SELECT id, email, password_hash, role, created_at FROM admin_users WHERE email = ?`
	var u AdminUser
	var createdAtStr string
	err := c.db.QueryRowContext(ctx, query, email).Scan(&u.ID, &u.Email, &u.PasswordHash, &u.Role, &createdAtStr)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrAdminNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("query admin: %w", err)
	}
	u.CreatedAt, _ = time.Parse("2006-01-02 15:04:05", createdAtStr)
	return &u, nil
}

func (c *DB) RecordAdminAudit(ctx context.Context, adminID, action, targetType, targetID, details, ip string) error {
	id := fmt.Sprintf("ada_%d", time.Now().UnixNano())
	query := `
	INSERT INTO admin_audit_log (id, admin_id, action, target_type, target_id, details, ip_address, created_at)
	VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`
	_, err := c.db.ExecContext(ctx, query, id, adminID, action, targetType, targetID, details, ip)
	return err
}
