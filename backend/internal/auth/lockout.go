package auth

import (
	"fmt"
	"sync"
	"time"
)

type attempt struct {
	count       int
	lockedUntil time.Time
	lastAttempt time.Time
}

type LockoutManager struct {
	mu           sync.Mutex
	attempts     map[string]*attempt
	maxAttempts  int
	lockDuration time.Duration
}

func NewLockoutManager(maxAttempts int, lockDuration time.Duration) *LockoutManager {
	lm := &LockoutManager{
		attempts:     make(map[string]*attempt),
		maxAttempts:  maxAttempts,
		lockDuration: lockDuration,
	}

	// Purge expired records periodically
	go func() {
		ticker := time.NewTicker(5 * time.Minute)
		for range ticker.C {
			lm.cleanup()
		}
	}()

	return lm
}

func (lm *LockoutManager) Check(key string) (bool, time.Duration) {
	lm.mu.Lock()
	defer lm.mu.Unlock()

	att, exists := lm.attempts[key]
	if !exists {
		return false, 0
	}

	now := time.Now()
	if now.Before(att.lockedUntil) {
		return true, att.lockedUntil.Sub(now)
	}

	return false, 0
}

func (lm *LockoutManager) RecordFailure(key string) (bool, time.Duration) {
	lm.mu.Lock()
	defer lm.mu.Unlock()

	now := time.Now()
	att, exists := lm.attempts[key]
	if !exists {
		lm.attempts[key] = &attempt{
			count:       1,
			lastAttempt: now,
		}
		return false, 0
	}

	// Reset if last attempt was more than lockDuration ago
	if now.Sub(att.lastAttempt) > lm.lockDuration {
		att.count = 1
		att.lastAttempt = now
		att.lockedUntil = time.Time{}
		return false, 0
	}

	att.count++
	att.lastAttempt = now

	if att.count >= lm.maxAttempts {
		// Calculate backoff: baseline lockDuration * multiplier based on additional failures
		multiplier := 1 << (att.count - lm.maxAttempts)
		if multiplier > 8 {
			multiplier = 8
		}
		duration := lm.lockDuration * time.Duration(multiplier)
		att.lockedUntil = now.Add(duration)
		return true, duration
	}

	return false, 0
}

func (lm *LockoutManager) Reset(key string) {
	lm.mu.Lock()
	defer lm.mu.Unlock()
	delete(lm.attempts, key)
}

func (lm *LockoutManager) cleanup() {
	lm.mu.Lock()
	defer lm.mu.Unlock()

	now := time.Now()
	for k, att := range lm.attempts {
		if now.Sub(att.lastAttempt) > 2*lm.lockDuration && now.After(att.lockedUntil) {
			delete(lm.attempts, k)
		}
	}
}

func LockoutKey(clinicID, identifier string) string {
	return fmt.Sprintf("%s:%s", clinicID, identifier)
}

