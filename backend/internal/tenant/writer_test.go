package tenant

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"testing"
)

func TestWriterSerialization(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-writer-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	dbPath := filepath.Join(tempDir, "writer_test.db")
	ctx := context.Background()

	tdb, err := Open(ctx, "writer-test", dbPath)
	if err != nil {
		t.Fatalf("failed to open tenant db: %v", err)
	}
	defer tdb.Close()

	// Create test table
	err = tdb.Write(ctx, func(db *sql.DB) error {
		_, err := db.Exec(`CREATE TABLE test_counter (id INTEGER PRIMARY KEY, count INTEGER);`)
		return err
	})
	if err != nil {
		t.Fatalf("failed to create test table: %v", err)
	}

	err = tdb.Write(ctx, func(db *sql.DB) error {
		_, err := db.Exec(`INSERT INTO test_counter (id, count) VALUES (1, 0);`)
		return err
	})
	if err != nil {
		t.Fatalf("failed to insert initial row: %v", err)
	}

	// Spin up 20 concurrent writer goroutines updating the row
	var wg sync.WaitGroup
	errCh := make(chan error, 20)

	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func(workerID int) {
			defer wg.Done()
			err := tdb.WriteTx(ctx, func(tx *sql.Tx) error {
				var current int
				err := tx.QueryRow("SELECT count FROM test_counter WHERE id = 1").Scan(&current)
				if err != nil {
					return fmt.Errorf("read: %w", err)
				}
				_, err = tx.Exec("UPDATE test_counter SET count = ? WHERE id = 1", current+1)
				if err != nil {
					return fmt.Errorf("update: %w", err)
				}
				return nil
			})
			if err != nil {
				errCh <- err
			}
		}(i)
	}

	wg.Wait()
	close(errCh)

	for err := range errCh {
		t.Fatalf("concurrent write failed (SQLITE_BUSY detected): %v", err)
	}

	// Verify final count is exactly 20
	var finalCount int
	err = tdb.DB().QueryRow("SELECT count FROM test_counter WHERE id = 1").Scan(&finalCount)
	if err != nil {
		t.Fatalf("read final count: %v", err)
	}

	if finalCount != 20 {
		t.Errorf("expected final count 20, got %d", finalCount)
	}
}

