package tenant

import (
	"context"
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestTenantCacheLRU(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-cache-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	pathSolver := func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	}

	// Capacity 2
	cache := NewCache(2, pathSolver)
	defer cache.CloseAll()

	ctx := context.Background()

	// 1. Fetch tenant-a
	_, err = cache.Get(ctx, "tenant-a")
	if err != nil {
		t.Fatalf("failed to get tenant-a: %v", err)
	}
	if cache.Len() != 1 {
		t.Fatalf("expected cache len 1, got %d", cache.Len())
	}

	// 2. Fetch tenant-b
	_, err = cache.Get(ctx, "tenant-b")
	if err != nil {
		t.Fatalf("failed to get tenant-b: %v", err)
	}
	if cache.Len() != 2 {
		t.Fatalf("expected cache len 2, got %d", cache.Len())
	}

	// 3. Re-access tenant-a via cache.Get so tenant-b becomes the least-recently used
	_, err = cache.Get(ctx, "tenant-a")
	if err != nil {
		t.Fatalf("failed to re-get tenant-a: %v", err)
	}

	// 4. Fetch tenant-c -> should evict tenant-b
	_, err = cache.Get(ctx, "tenant-c")
	if err != nil {
		t.Fatalf("failed to get tenant-c: %v", err)
	}
	if cache.Len() != 2 {
		t.Fatalf("expected cache len 2, got %d", cache.Len())
	}

	// Verify tenant-b is evicted from map
	cache.mu.Lock()
	_, existsB := cache.items["tenant-b"]
	_, existsA := cache.items["tenant-a"]
	_, existsC := cache.items["tenant-c"]
	cache.mu.Unlock()

	if existsB {
		t.Errorf("tenant-b should have been evicted")
	}
	if !existsA || !existsC {
		t.Errorf("expected tenant-a and tenant-c in cache")
	}
}

func TestTenantCacheCloseIdle(t *testing.T) {
	tempDir, err := os.MkdirTemp("", "clinic-idle-test-*")
	if err != nil {
		t.Fatalf("failed to create temp dir: %v", err)
	}
	defer os.RemoveAll(tempDir)

	cache := NewCache(5, func(slug string) string {
		return filepath.Join(tempDir, slug+".db")
	})
	defer cache.CloseAll()

	ctx := context.Background()
	tdb, err := cache.Get(ctx, "idle-tenant")
	if err != nil {
		t.Fatalf("failed to get idle-tenant: %v", err)
	}

	// Manually set lastUsed to 15 minutes ago
	tdb.lastUsed.Store(time.Now().Add(-15 * time.Minute).UnixNano())

	closed := cache.CloseIdle(10 * time.Minute)
	if closed != 1 {
		t.Errorf("expected 1 idle handle closed, got %d", closed)
	}

	if cache.Len() != 0 {
		t.Errorf("expected cache len 0 after idle close, got %d", cache.Len())
	}
}
