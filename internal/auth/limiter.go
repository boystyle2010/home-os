package auth

import (
	"net"
	"net/http"
	"os"
	"sort"
	"strings"
	"sync"
	"time"
)

// limiter slows down password and PIN guessing: after `free` failures for a key
// (an IP or a username) it blocks that key, doubling the wait each time up to max.
type limiter struct {
	mu    sync.Mutex
	free  int
	base  time.Duration
	max   time.Duration
	hits  map[string]*limitEntry
	gates map[string]*sync.Mutex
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

// Hold giữ khoá của từng key trong suốt một lần thử (kể cả lúc băm).
// Mọi request cùng key xếp hàng, nên cửa "đọc số lần sai" và bước ghi không còn khe hở.
// unlock luôn phải được gọi.
func (l *limiter) Hold(keys ...string) (time.Duration, func()) {
	uniq := make([]string, 0, len(keys))
	seen := map[string]bool{}
	for _, k := range keys {
		if k == "" || seen[k] {
			continue
		}
		seen[k] = true
		uniq = append(uniq, k)
	}
	sort.Strings(uniq)
	mus := make([]*sync.Mutex, len(uniq))
	for i, k := range uniq {
		mus[i] = l.mutexFor(k)
		mus[i].Lock()
	}
	return l.wait(keys...), func() {
		for i := len(mus) - 1; i >= 0; i-- {
			mus[i].Unlock()
		}
	}
}

func (l *limiter) mutexFor(key string) *sync.Mutex {
	l.mu.Lock()
	defer l.mu.Unlock()
	if l.gates == nil {
		l.gates = map[string]*sync.Mutex{}
	}
	g := l.gates[key]
	if g == nil {
		g = &sync.Mutex{}
		l.gates[key] = g
	}
	return g
}

func clientIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	// Behind Cloudflare Tunnel every household member shares the connector's
	// address, so one person guessing passwords locked everyone. Trust
	// CF-Connecting-IP only when the TCP peer is the local connector
	// (loopback or a Docker bridge), not a device on the home LAN.
	if cf := strings.TrimSpace(r.Header.Get("CF-Connecting-IP")); cf != "" && trustedProxyPeer(host) {
		if ip := net.ParseIP(cf); ip != nil {
			return "ip:" + ip.String()
		}
	}
	return "ip:" + host
}

func trustedProxyPeer(host string) bool {
	ip := net.ParseIP(host)
	if ip == nil {
		return false
	}
	if ip.IsLoopback() {
		return true
	}
	if _, docker, err := net.ParseCIDR("172.16.0.0/12"); err == nil && docker.Contains(ip) {
		return true
	}
	for _, item := range strings.Split(os.Getenv("HOMEOS_TRUSTED_PROXIES"), ",") {
		item = strings.TrimSpace(item)
		if item == "" {
			continue
		}
		if _, n, err := net.ParseCIDR(item); err == nil && n.Contains(ip) {
			return true
		}
		if one := net.ParseIP(item); one != nil && one.Equal(ip) {
			return true
		}
	}
	return false
}

func userKey(name string) string { return "user:" + strings.ToLower(strings.TrimSpace(name)) }
