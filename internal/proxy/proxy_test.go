package proxy

import (
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRewriteLocation(t *testing.T) {
	cases := map[string]string{
		"/login":                         "/proxy/amp/login",
		"/proxy/amp/x":                   "/proxy/amp/x",
		"http://10.0.0.5:8000/login?a=1": "/proxy/amp/login?a=1",
		"https://accounts.example.com/o": "https://accounts.example.com/o",
		"next":                           "next",
	}
	for in, want := range cases {
		if got := rewriteLocation(in, "/proxy/amp", "10.0.0.5:8000", "homeos.lan"); got != want {
			t.Errorf("rewriteLocation(%q) = %q, want %q", in, got, want)
		}
	}
}

func TestRewriteSetCookie(t *testing.T) {
	got := rewriteSetCookie("s=1; Path=/; Domain=10.0.0.5; Secure; HttpOnly", false)
	if strings.Contains(got, "Domain") || strings.Contains(got, "Secure") || !strings.Contains(got, "HttpOnly") {
		t.Fatalf("unexpected cookie: %q", got)
	}
}

func TestRewriteHTML(t *testing.T) {
	in := `<html><head><link href="/a.css"><script src="//cdn.x/y.js"></script></head><img src="http://10.0.0.5:8000/i.png"><form action="/login"></form></html>`
	out := rewriteHTML(in, "/proxy/amp", "http://10.0.0.5:8000")
	for _, want := range []string{
		`<head><script src="/proxy/amp/__homeos__/shim.js"></script>`,
		`href="/proxy/amp/a.css"`,
		`src="//cdn.x/y.js"`,
		`src="/proxy/amp/i.png"`,
		`action="/proxy/amp/login"`,
	} {
		if !strings.Contains(out, want) {
			t.Errorf("missing %q in %s", want, out)
		}
	}
}

func TestEscapedNavigationIsRedirectedBackIntoPrefix(t *testing.T) {
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if c, _ := r.Cookie(HomeOSCookie); c != nil {
			t.Error("Home OS session cookie leaked upstream")
		}
		_, _ = io.WriteString(w, "asset:"+r.URL.Path)
	}))
	defer upstream.Close()
	h := NewHandler(func(string) (string, error) { return upstream.URL, nil })

	nav := httptest.NewRequest(http.MethodGet, "/login?x=1", nil)
	nav.Header.Set("Sec-Fetch-Mode", "navigate")
	rec := httptest.NewRecorder()
	h.HandleEscaped(rec, nav, "amp")
	if rec.Code != http.StatusFound || rec.Header().Get("Location") != "/proxy/amp/login?x=1" {
		t.Fatalf("navigation: got %d %q", rec.Code, rec.Header().Get("Location"))
	}

	sub := httptest.NewRequest(http.MethodGet, "/static/app.js", nil)
	sub.Header.Set("Sec-Fetch-Mode", "no-cors")
	sub.AddCookie(&http.Cookie{Name: HomeOSCookie, Value: "secret"})
	rec = httptest.NewRecorder()
	h.HandleEscaped(rec, sub, "amp")
	if body := rec.Body.String(); body != "asset:/static/app.js" {
		t.Fatalf("sub-resource: got %q", body)
	}

	sw := httptest.NewRequest(http.MethodGet, "/sw.js", nil)
	sw.Header.Set("Service-Worker", "script")
	rec = httptest.NewRecorder()
	h.HandleEscaped(rec, sw, "amp")
	if rec.Code != http.StatusNotFound {
		t.Fatalf("service worker script should be refused, got %d", rec.Code)
	}
}
