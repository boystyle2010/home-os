package homeassistant

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

func init() { safeurl.AllowLoopbackForTest() }

func fakeHA(xfo string) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if xfo != "" {
			w.Header().Set("X-Frame-Options", xfo)
		}
		switch r.URL.Path {
		case "/api/":
			panic("must not call /api/ (Home Assistant counts it as a failed login)")
		case "/manifest.json":
			_, _ = w.Write([]byte(`{"name":"Home Assistant","short_name":"Home Assistant"}`))
		case "/":
			http.Redirect(w, r, "/onboarding.html", http.StatusFound)
		default:
			_, _ = w.Write([]byte("<html></html>"))
		}
	}))
}

func TestCheck(t *testing.T) {
	blocked := fakeHA("SAMEORIGIN")
	defer blocked.Close()
	r := Check(context.Background(), blocked.URL+"/")
	if !r.Reachable || !r.HomeAssistant || !r.FrameBlocked || r.Error != "" {
		t.Fatalf("blocked: %+v", r)
	}
	open := fakeHA("")
	defer open.Close()
	if r := Check(context.Background(), open.URL); !r.HomeAssistant || r.FrameBlocked {
		t.Fatalf("open: %+v", r)
	}
	other := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer other.Close()
	if r := Check(context.Background(), other.URL); r.HomeAssistant || r.Error == "" {
		t.Fatalf("other: %+v", r)
	}
	if r := Check(context.Background(), "ftp://x"); r.Error == "" {
		t.Fatal("bad url accepted")
	}
}

func TestFrameAncestors(t *testing.T) {
	h := http.Header{}
	h.Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'self'")
	if b, _ := frameBlocked(h); !b {
		t.Fatal("frame-ancestors 'self' should block")
	}
	h.Set("Content-Security-Policy", "frame-ancestors https://home.example.com")
	if b, _ := frameBlocked(h); b {
		t.Fatal("listed host should not count as blocked")
	}
}
