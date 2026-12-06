package docker

import (
	"context"
	"encoding/json"
	"net"
	"net/http"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
)

// Fake Docker API on a unix socket: one running container whose counters grow per call.
func TestStatsCollector(t *testing.T) {
	sock := filepath.Join(t.TempDir(), "docker.sock")
	ln, err := net.Listen("unix", sock)
	if err != nil {
		t.Fatal(err)
	}
	var calls int64
	srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/containers/json":
			json.NewEncoder(w).Encode([]map[string]any{
				{"Id": "aaaaaaaaaaaaaaaa", "Names": []string{"/jellyfin"}, "Image": "jellyfin/jellyfin", "State": "running"},
				{"Id": "bbbbbbbbbbbbbbbb", "Names": []string{"/old"}, "Image": "x", "State": "exited"},
			})
		case strings.HasSuffix(r.URL.Path, "/stats"):
			if r.URL.Query().Get("one-shot") != "true" {
				t.Errorf("stats should be one-shot: %s", r.URL.RawQuery)
			}
			n := uint64(atomic.AddInt64(&calls, 1))
			json.NewEncoder(w).Encode(map[string]any{
				"cpu_stats":    map[string]any{"cpu_usage": map[string]any{"total_usage": n * 500}, "system_cpu_usage": n * 4000, "online_cpus": 4},
				"memory_stats": map[string]any{"usage": 300 << 20, "limit": 1000 << 20, "stats": map[string]any{"inactive_file": 100 << 20}},
				"networks":     map[string]any{"eth0": map[string]any{"rx_bytes": n * 1000, "tx_bytes": n * 10}},
			})
		case strings.HasSuffix(r.URL.Path, "/json"):
			w.Write([]byte(`{"State":{"StartedAt":"2026-12-01T10:00:00Z"}}`))
		default:
			http.NotFound(w, r)
		}
	})}
	go srv.Serve(ln)
	defer srv.Close()

	sc := NewStatsCollector(NewClient(sock, "127.0.0.1"))
	res, err := sc.Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if res.Total != 2 || res.Stopped != 1 || len(res.Containers) != 1 {
		t.Fatalf("unexpected result %+v", res)
	}
	c := res.Containers[0]
	// 500 / 4000 * 4 CPUs = 50 %; memory 300 MiB - 100 MiB inactive = 200 MiB of 1000.
	if c.CPUPercent != 50 || c.MemBytes != 200<<20 || c.MemPercent != 20 || c.Name == "" {
		t.Fatalf("unexpected stat %+v", c)
	}
	if c.RxRate <= 0 || c.StartedAt.IsZero() || res.Warming {
		t.Fatalf("rates / start time missing %+v warming=%v", c, res.Warming)
	}
	// Cached: no new Docker call within a few seconds.
	before := atomic.LoadInt64(&calls)
	if _, err := sc.Collect(context.Background()); err != nil || atomic.LoadInt64(&calls) != before {
		t.Fatalf("expected cached result")
	}
}
