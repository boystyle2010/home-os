package auth

import (
	"net/http"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"
)

// A blocked address must not be able to fill the memory with long usernames.
func TestLoginFloodKeepsNothing(t *testing.T) {
	m, srv := newServer(t)
	c := newClient(t, srv)
	if code, _ := c.do("POST", "/api/auth/setup", map[string]any{"username": "admin", "password": "correct horse", "confirm": "correct horse"}); code != 200 {
		t.Fatalf("setup %d", code)
	}
	evil := newClient(t, srv)
	long := strings.Repeat("x", 50<<10)
	codes := map[int]int{}
	for i := 0; i < 200; i++ {
		code, _ := evil.do("POST", "/api/auth/login", map[string]any{"username": long + strconv.Itoa(i), "password": "nope"})
		codes[code]++
	}
	if codes[http.StatusUnauthorized] != 5 || codes[http.StatusTooManyRequests] != 195 {
		t.Fatalf("codes %v, want 5 x 401 then 429", codes)
	}
	m.lim.mu.Lock()
	defer m.lim.mu.Unlock()
	if len(m.lim.gates) != 0 {
		t.Fatalf("%d gates left after the flood", len(m.lim.gates))
	}
	if len(m.lim.hits) > 6 { // the address + the 5 names that were really tried
		t.Fatalf("%d hits left after the flood", len(m.lim.hits))
	}
}

func TestParallelLoginBurst(t *testing.T) {
	_, srv := newServer(t)
	c := newClient(t, srv)
	c.do("POST", "/api/auth/setup", map[string]any{"username": "admin", "password": "correct horse", "confirm": "correct horse"})
	var mu sync.Mutex
	codes := map[int]int{}
	var wg sync.WaitGroup
	for i := 0; i < 20; i++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			code, _ := newClient(t, srv).do("POST", "/api/auth/login", map[string]any{"username": "admin", "password": "nope"})
			mu.Lock()
			codes[code]++
			mu.Unlock()
		}()
	}
	wg.Wait()
	if codes[401] != 5 || codes[429] != 15 {
		t.Fatalf("codes %v, want 5 x 401 and 15 x 429", codes)
	}
}

func TestLimiterDropsStaleHits(t *testing.T) {
	l := newLimiter()
	l.fail("ip:old")
	l.hits[hashKey("ip:old")].seen = time.Now().Add(-2 * time.Hour)
	l.swept = time.Now().Add(-2 * sweepEvery)
	l.fail("ip:new")
	if len(l.hits) != 1 || l.hits[hashKey("ip:new")] == nil {
		t.Fatalf("stale entry kept: %d hits", len(l.hits))
	}
}
