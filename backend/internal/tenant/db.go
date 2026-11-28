package tenant

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"sync/atomic"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/tenant/migrations"
	_ "modernc.org/sqlite"
)

type TenantDB struct {
	Slug     string
	Path     string
	db       *sql.DB
	writeMu  sync.Mutex
	lastUsed atomic.Int64
}

func Open(ctx context.Context, slug, dbPath string) (*TenantDB, error) {
	// Ensure parent directory exists
	if dir := filepath.Dir(dbPath); dir != "" {
		if err := os.MkdirAll(dir, 0755); err != nil {
			return nil, fmt.Errorf("create tenant db directory: %w", err)
		}
	}

	// Apply PRAGMAs via DSN query parameters where supported, and exec remaining
	dsn := fmt.Sprintf("%s?_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)&_pragma=foreign_keys(ON)&_pragma=cache_size(-2000)&_pragma=mmap_size(0)&_pragma=temp_store(FILE)", dbPath)
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("open tenant sqlite %s: %w", slug, err)
	}

	// Read pool: max 4 open connections, max 2 idle
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(2)
	db.SetConnMaxLifetime(30 * time.Minute)

	t := &TenantDB{
		Slug: slug,
		Path: dbPath,
		db:   db,
	}
	t.Touch()

	// Run automatic embedded migrations
	if err := migrations.Run(ctx, db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("auto-migrate tenant %s: %w", slug, err)
	}

	return t, nil
}

func (t *TenantDB) DB() *sql.DB {
	t.Touch()
	return t.db
}

func (t *TenantDB) Touch() {
	t.lastUsed.Store(time.Now().UnixNano())
}

func (t *TenantDB) LastUsed() time.Time {
	return time.Unix(0, t.lastUsed.Load())
}

// Write serializes write operations across callers using a dedicated per-tenant mutex.
func (t *TenantDB) Write(ctx context.Context, fn func(db *sql.DB) error) error {
	t.writeMu.Lock()
	defer t.writeMu.Unlock()
	t.Touch()

	return fn(t.db)
}

// WriteTx serializes transaction writes across callers to avoid SQLITE_BUSY.
func (t *TenantDB) WriteTx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	t.writeMu.Lock()
	defer t.writeMu.Unlock()
	t.Touch()

	tx, err := t.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin write tx: %w", err)
	}

	if err := fn(tx); err != nil {
		_ = tx.Rollback()
		return err
	}

	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit write tx: %w", err)
	}

	return nil
}

func (t *TenantDB) Close() error {
	t.writeMu.Lock()
	defer t.writeMu.Unlock()
	return t.db.Close()
}

