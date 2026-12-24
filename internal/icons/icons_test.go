package icons

import (
	"bytes"
	"context"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

func init() { safeurl.AllowLoopbackForTest() }

// 1×1 transparent PNG
var pngPixel, _ = base64.StdEncoding.DecodeString("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=")

func fakeCDN(t *testing.T) *httptest.Server {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/tree.json":
			_, _ = w.Write([]byte(`{"png":["beszel.png","home-assistant.png","adguard-home.png","jellyfin.png","appmanager.png"],"svg":[]}`))
		case "/png/beszel.png":
			w.Header().Set("Content-Type", "image/png")
			_, _ = w.Write(pngPixel)
		default:
			http.NotFound(w, r)
		}
	}))
	t.Cleanup(srv.Close)
	return srv
}

func newStore(t *testing.T) *Store {
	s, err := NewStore(t.TempDir(), fakeCDN(t).URL)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.EnsureCatalog(context.Background()); err != nil {
		t.Fatal(err)
	}
	return s
}

func TestGuess(t *testing.T) {
	s := newStore(t)
	cases := map[string][]string{
		"beszel":         {"beszel", "henrygd/beszel:latest"},
		"home-assistant": {"homeassistant", "ghcr.io/home-assistant/home-assistant:stable"},
		"adguard-home":   {"adguard", "adguard/adguardhome:latest", "AdGuard Home"},
		"appmanager":     {"appmanager-pro", "ghcr.io/boystyle2010/appmanager-pro:latest"},
		"":               {"my-random-thing", "ghcr.io/x/unknown:1"},
	}
	for want, cands := range cases {
		if got := s.Guess(cands...); got != want {
			t.Errorf("Guess(%v) = %q, want %q", cands, got, want)
		}
	}
}

func TestSearchOrder(t *testing.T) {
	s := newStore(t)
	got := s.Search("home", 10)
	if len(got) == 0 || got[0] != "home-assistant" {
		t.Fatalf("prefix match should come first: %v", got)
	}
	if !contains(s.Search("adguard", 10), "adguard-home") {
		t.Fatal("substring search failed")
	}
}

func TestServeAndCacheDashboardIcon(t *testing.T) {
	s := newStore(t)
	for i := 0; i < 2; i++ { // second call is served from disk
		rec := httptest.NewRecorder()
		s.ServeDashboardIcon(rec, httptest.NewRequest("GET", "/x", nil), "beszel.png")
		if rec.Code != 200 || !bytes.Equal(rec.Body.Bytes(), pngPixel) {
			t.Fatalf("call %d: %d", i, rec.Code)
		}
	}
	rec := httptest.NewRecorder()
	s.ServeDashboardIcon(rec, httptest.NewRequest("GET", "/x", nil), "../../etc/passwd.png")
	if rec.Code != 404 {
		t.Fatalf("path traversal must be refused, got %d", rec.Code)
	}
}

func TestUploadRejectsSVGAndHTML(t *testing.T) {
	s := newStore(t)
	if _, err := s.SaveUpload(strings.NewReader(`<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`)); err == nil {
		t.Fatal("svg upload must be refused")
	}
	ref, err := s.SaveUpload(bytes.NewReader(pngPixel))
	if err != nil || !strings.HasPrefix(ref, "img:up-") {
		t.Fatalf("png upload: %q %v", ref, err)
	}
}

func TestFavicon(t *testing.T) {
	app := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/":
			w.Header().Set("Content-Type", "text/html")
			_, _ = w.Write([]byte(`<html><head><link rel="icon" href="/static/fav.svg"><link rel="apple-touch-icon" href="/static/apple.png"></head></html>`))
		case "/static/apple.png":
			_, _ = w.Write(pngPixel)
		default:
			http.NotFound(w, r)
		}
	}))
	defer app.Close()
	s := newStore(t)
	ref, err := s.FetchFavicon(context.Background(), app.URL)
	if err != nil || !strings.HasPrefix(ref, "img:fav-") {
		t.Fatalf("favicon: %q %v", ref, err)
	}
	base, _ := url.Parse("http://x/app/")
	links := iconLinks(base, `<link rel="shortcut icon" href="f.ico"><link href='/a.png' rel='apple-touch-icon'>`)
	if len(links) != 2 || links[0] != "http://x/a.png" || links[1] != "http://x/app/f.ico" {
		t.Fatalf("iconLinks: %v", links)
	}
}

func contains(xs []string, v string) bool {
	for _, x := range xs {
		if x == v {
			return true
		}
	}
	return false
}
