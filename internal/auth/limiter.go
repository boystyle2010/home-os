package auth

import (
	"net"
	"net/http"
	"strings"
	"sync"
	"time"
)

// limiter slows down password and PIN guessing: after `free` failures for a key
// (an IP or a username) it blocks that key, doubling the wait each time up to max.
type limiter struct {
	mu   sync.Mutex
	free int
	base time.Duration
	max  time.Duration
	hits map[string]*limitEntry
}

type limitEntry struct {
	fails int
	until time.Time
	seen  time.Time
}

func newLimiter() *limiter {
	return &limiter{free: 5, base: 30 * time.Second, max: 15 * time.Minute, hits: map[string]*limitEntry{}}
}

// wait returns how long the keys are still blocked (0 = allowed).
func (l *limiter) wait(keys ...string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	var longest time.Duration
	for _, k := range keys {
		if e := l.hits[k]; e != nil && e.until.After(now) {
			if d := e.until.Sub(now); d > longest {
				longest = d
			}
		}
	}
	return longest
}

func (l *limiter) fail(keys ...string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	for _, k := range keys {
		e := l.hits[k]
		if e == nil || now.Sub(e.seen) > time.Hour {
			e = &limitEntry{}
			l.hits[k] = e
		}
		e.fails++
		e.seen = now
		if over := e.fails - l.free; over >= 0 {
			d := l.base << min(over, 10)
			if d > l.max {
				d = l.max
			}
			e.until = now.Add(d)
		}
	}
	if len(l.hits) > 10_000 { // drop stale entries
		for k, e := range l.hits {
			if now.Sub(e.seen) > time.Hour {
				delete(l.hits, k)
			}
		}
	}
}

func (l *limiter) reset(keys ...string) {
	l.mu.Lock()
	defer l.mu.Unlock()
	for _, k := range keys {
		delete(l.hits, k)
	}
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	return "ip:" + host
}

func userKey(name string) string { return "user:" + strings.ToLower(strings.TrimSpace(name)) }
