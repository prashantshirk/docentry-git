package middleware

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"

	"github.com/prashantshirk/docentry-git/backend/internal/response"
	"golang.org/x/time/rate"
)

type ipLimiter struct {
	limiter  *rate.Limiter
	lastSeen time.Time
}

type IPRateLimiter struct {
	mu      sync.Mutex
	ips     map[string]*ipLimiter
	rate    rate.Limit
	burst   int
	cleanup time.Duration
}

func NewIPRateLimiter(r rate.Limit, b int) *IPRateLimiter {
	limiter := &IPRateLimiter{
		ips:     make(map[string]*ipLimiter),
		rate:    r,
		burst:   b,
		cleanup: 5 * time.Minute,
	}

	// Purge stale IP entries every 3 minutes to keep memory minimal
	go func() {
		ticker := time.NewTicker(3 * time.Minute)
		for range ticker.C {
			limiter.cleanupStale()
		}
	}()

	return limiter
}

func (i *IPRateLimiter) cleanupStale() {
	i.mu.Lock()
	defer i.mu.Unlock()

	now := time.Now()
	for ip, item := range i.ips {
		if now.Sub(item.lastSeen) > i.cleanup {
			delete(i.ips, ip)
		}
	}
}

func (i *IPRateLimiter) getLimiter(ip string) *rate.Limiter {
	i.mu.Lock()
	defer i.mu.Unlock()

	lim, exists := i.ips[ip]
	if !exists {
		l := rate.NewLimiter(i.rate, i.burst)
		i.ips[ip] = &ipLimiter{limiter: l, lastSeen: time.Now()}
		return l
	}

	lim.lastSeen = time.Now()
	return lim.limiter
}

func RateLimit(limiter *IPRateLimiter) func(next http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ip := getIP(r)
			lim := limiter.getLimiter(ip)

			if !lim.Allow() {
				response.Error(w, http.StatusTooManyRequests, "RATE_LIMIT_EXCEEDED", "Too many requests from this IP address")
				return
			}

			next.ServeHTTP(w, r)
		})
	}
}

func getIP(r *http.Request) string {
	// Look at CF-Connecting-IP or X-Forwarded-For if behind Cloudflare Tunnel
	if cfIP := r.Header.Get("CF-Connecting-IP"); cfIP != "" {
		return strings.TrimSpace(cfIP)
	}

	if xff := r.Header.Get("X-Forwarded-For"); xff != "" {
		parts := strings.Split(xff, ",")
		return strings.TrimSpace(parts[0])
	}

	ip, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		return r.RemoteAddr
	}
	return ip
}

