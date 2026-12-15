package omnidrive

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestStatusAndList(t *testing.T) {
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer odp_good" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		calls++
		switch r.URL.Path {
		case "/__wpro_api/v1/info":
			_ = json.NewEncoder(w).Encode(map[string]any{"version": "1.0.43", "user": "admin"})
		case "/__wpro_api/v1/storage":
			_ = json.NewEncoder(w).Encode(map[string]any{"total": 1000, "used": 400, "free": 600, "folders": []map[string]any{{"name": "media", "bytes": 300}}})
		case "/__wpro_api/v1/list":
			if r.URL.Query().Get("path") != "/media/Phim hay" {
				t.Errorf("path %q", r.URL.Query().Get("path"))
			}
			_ = json.NewEncoder(w).Encode(map[string]any{"path": "/media/Phim hay", "items": []map[string]any{{"name": "a.mkv", "size": 5}}, "total": 1})
		}
	}))
	defer srv.Close()
	c := New()
	st := c.Status(context.Background(), srv.URL, "odp_good", time.Minute, false)
	if !st.OK || st.Version != "1.0.43" || st.Used != 400 || len(st.Folders) != 1 {
		t.Fatalf("status %+v", st)
	}
	n := calls
	c.Status(context.Background(), srv.URL, "odp_good", time.Minute, false)
	if calls != n {
		t.Fatal("status not cached")
	}
	l, err := c.List(context.Background(), srv.URL, "odp_good", "/media/Phim hay")
	if err != nil || len(l.Items) != 1 || l.Items[0].Name != "a.mkv" {
		t.Fatalf("list %+v %v", l, err)
	}
	bad := c.Status(context.Background(), srv.URL, "odp_bad", time.Minute, false)
	if bad.OK || bad.Error == "" {
		t.Fatalf("bad token accepted: %+v", bad)
	}
	if _, err := c.List(context.Background(), srv.URL, "odp_good", "../etc"); err == nil {
		t.Fatal("relative path accepted")
	}
}

func TestSafeNext(t *testing.T) {
	cases := map[string]string{
		"/media/My%20Movies/": "/media/My%20Movies/",
		"/":                   "/",
		"":                    "/",
		"//evil.com/":         "/",
		"https://evil.com/":   "/",
		"/__wpro_api/exec":    "/",
		"/a\\b":               "/",
		"/a\nb":               "/",
	}
	for in, want := range cases {
		if got := SafeNext(in); got != want {
			t.Errorf("SafeNext(%q) = %q, want %q", in, got, want)
		}
	}
}

// A browser that drops the request (iPhone locks, page reloads) must not leave
// "context canceled" cached; a short outage shows the last good answer.
func TestStatusSurvivesCancelAndOutage(t *testing.T) {
	down := false
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if down {
			w.WriteHeader(http.StatusBadGateway)
			return
		}
		switch r.URL.Path {
		case "/__wpro_api/v1/info":
			_ = json.NewEncoder(w).Encode(map[string]any{"version": "1.1.26"})
		case "/__wpro_api/v1/storage":
			_ = json.NewEncoder(w).Encode(map[string]any{"total": 1000, "used": 400, "free": 600})
		}
	}))
	defer srv.Close()
	c := New()

	// The caller's context is already canceled: the fetch still runs to the end.
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if st := c.Status(ctx, srv.URL, "odp_x", time.Minute, false); !st.OK || st.Free != 600 {
		t.Fatalf("canceled request: %+v", st)
	}

	// OmniDrive briefly fails: the last good answer is kept, the failure is not cached long.
	down = true
	if st := c.Status(context.Background(), srv.URL, "odp_x", 0, false); !st.OK || st.Free != 600 {
		t.Fatalf("outage did not keep the last good answer: %+v", st)
	}
	if st := c.Status(context.Background(), srv.URL, "odp_x", time.Minute, false); !st.OK {
		t.Fatalf("cached failure shown instead of the last good answer: %+v", st)
	}
	c.mu.Lock()
	c.cached.FetchedAt = time.Now().Add(-errMaxAge - time.Second).UnixMilli()
	c.mu.Unlock()
	down = false
	if st := c.Status(context.Background(), srv.URL, "odp_x", time.Minute, false); !st.OK {
		t.Fatalf("not refetched after errMaxAge: %+v", st)
	}

	// After a settings change there is no stale answer to fall back on.
	c.Invalidate()
	down = true
	if st := c.Status(context.Background(), srv.URL, "odp_x", time.Minute, false); st.OK || st.Error == "" {
		t.Fatalf("expected an error after Invalidate: %+v", st)
	}
}
