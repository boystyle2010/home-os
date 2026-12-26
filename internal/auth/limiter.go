package auth

import (
	"bytes"
	"crypto/sha256"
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
	hits  map[limitKey]*limitEntry
	gates map[limitKey]*limitGate
	swept time.Time // last time stale hits were dropped
}

// limitKey is the hash of an IP / username key. A username comes from an
// unauthenticated request, so its length must not decide how much is kept.
type limitKey [sha256.Size]byte

func hashKey(k string) limitKey { return sha256.Sum256([]byte(k)) }

// limitGate is the lock of one key. refs counts the holders and the waiters;
// the last one removes the gate from the map.
type limitGate struct {
	mu   sync.Mutex
	refs int
}

// sweepEvery limits how often fail looks for stale hits (it walks the map).
const sweepEvery = time.Minute

type limitEntry struct {
	fails int
	until time.Time
	seen  time.Time
}

func newLimiter() *limiter {
	return &limiter{free: 5, base: 30 * time.Second, max: 15 * time.Minute, hits: map[limitKey]*limitEntry{}, gates: map[limitKey]*limitGate{}}
}

// wait returns how long the keys are still blocked (0 = allowed).
func (l *limiter) wait(keys ...string) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now()
	var longest time.Duration
	for _, k := range keys {
		if e := l.hits[hashKey(k)]; e != nil && e.until.After(now) {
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
	for _, raw := range keys {
		k := hashKey(raw)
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
	if now.Sub(l.swept) >= sweepEvery { // drop stale entries
		l.swept = now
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
		delete(l.hits, hashKey(k))
	}
}

// Hold giữ khoá của từng key trong suốt một lần thử (kể cả lúc băm).
// Mọi request cùng key xếp hàng, nên cửa "đọc số lần sai" và bước ghi không còn khe hở.
// unlock luôn phải được gọi.
func (l *limiter) Hold(keys ...string) (time.Duration, func()) {
	uniq := make([]limitKey, 0, len(keys))
	seen := map[limitKey]bool{}
	for _, raw := range keys {
		k := hashKey(raw)
		if raw == "" || seen[k] {
			continue
		}
		seen[k] = true
		uniq = append(uniq, k)
	}
	// One order for everyone, so two attempts never wait for each other.
	sort.Slice(uniq, func(i, j int) bool { return bytes.Compare(uniq[i][:], uniq[j][:]) < 0 })
	gates := make([]*limitGate, len(uniq))
	for i, k := range uniq {
		gates[i] = l.enter(k)
		gates[i].mu.Lock()
	}
	return l.wait(keys...), func() {
		for i := len(gates) - 1; i >= 0; i-- {
			gates[i].mu.Unlock()
			l.leave(uniq[i], gates[i])
		}
	}
}

func (l *limiter) enter(k limitKey) *limitGate {
	l.mu.Lock()
	defer l.mu.Unlock()
	g := l.gates[k]
	if g == nil {
		g = &limitGate{}
		l.gates[k] = g
	}
	g.refs++
	return g
}

func (l *limiter) leave(k limitKey, g *limitGate) {
	l.mu.Lock()
	defer l.mu.Unlock()
	if g.refs--; g.refs == 0 {
		delete(l.gates, k)
	}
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
