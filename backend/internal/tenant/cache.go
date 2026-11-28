package tenant

import (
	"container/list"
	"context"
	"fmt"
	"log/slog"
	"sync"
	"time"
)

type cacheEntry struct {
	slug string
	db   *TenantDB
}

type Cache struct {
	mu         sync.Mutex
	capacity   int
	dataDir    string
	items      map[string]*list.Element
	lruList    *list.List
	pathSolver func(slug string) string
}

func NewCache(capacity int, pathSolver func(slug string) string) *Cache {
	if capacity <= 0 {
		capacity = 16
	}
	return &Cache{
		capacity:   capacity,
		items:      make(map[string]*list.Element),
		lruList:    list.New(),
		pathSolver: pathSolver,
	}
}

func (c *Cache) Get(ctx context.Context, slug string) (*TenantDB, error) {
	c.mu.Lock()
	if elem, ok := c.items[slug]; ok {
		c.lruList.MoveToFront(elem)
		entry := elem.Value.(*cacheEntry)
		c.mu.Unlock()
		entry.db.Touch()
		return entry.db, nil
	}
	c.mu.Unlock()

	// Open outside lock to avoid blocking other tenants during migration
	dbPath := c.pathSolver(slug)
	tdb, err := Open(ctx, slug, dbPath)
	if err != nil {
		return nil, fmt.Errorf("open tenant handle: %w", err)
	}

	c.mu.Lock()
	defer c.mu.Unlock()

	// Check if opened while we were waiting
	if elem, ok := c.items[slug]; ok {
		_ = tdb.Close()
		c.lruList.MoveToFront(elem)
		entry := elem.Value.(*cacheEntry)
		entry.db.Touch()
		return entry.db, nil
	}

	// Evict least-recently used if at capacity
	if c.lruList.Len() >= c.capacity {
		oldest := c.lruList.Back()
		if oldest != nil {
			oldEntry := oldest.Value.(*cacheEntry)
			slog.Info("evicting LRU tenant handle", "slug", oldEntry.slug)
			delete(c.items, oldEntry.slug)
			c.lruList.Remove(oldest)
			_ = oldEntry.db.Close()
		}
	}

	entry := &cacheEntry{slug: slug, db: tdb}
	elem := c.lruList.PushFront(entry)
	c.items[slug] = elem

	return tdb, nil
}

// CloseIdle scans for handles unused for longer than maxIdle and closes them.
func (c *Cache) CloseIdle(maxIdle time.Duration) int {
	c.mu.Lock()
	defer c.mu.Unlock()

	now := time.Now()
	closed := 0

	var next *list.Element
	for elem := c.lruList.Back(); elem != nil; elem = next {
		next = elem.Prev()
		entry := elem.Value.(*cacheEntry)
		if now.Sub(entry.db.LastUsed()) > maxIdle {
			slog.Info("closing idle tenant handle", "slug", entry.slug, "idle_duration", now.Sub(entry.db.LastUsed()))
			delete(c.items, entry.slug)
			c.lruList.Remove(elem)
			_ = entry.db.Close()
			closed++
		}
	}

	return closed
}

func (c *Cache) CloseAll() {
	c.mu.Lock()
	defer c.mu.Unlock()

	for _, elem := range c.items {
		entry := elem.Value.(*cacheEntry)
		_ = entry.db.Close()
	}
	c.items = make(map[string]*list.Element)
	c.lruList.Init()
}

func (c *Cache) Len() int {
	c.mu.Lock()
	defer c.mu.Unlock()
	return len(c.items)
}

