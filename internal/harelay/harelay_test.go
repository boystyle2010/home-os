package harelay

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

// fakeHA answers like Home Assistant: X-Frame-Options on every page, a WebSocket echo
// on /api/websocket, and 400 to any X-Forwarded-For (untrusted proxy).
func fakeHA(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("X-Forwarded-For") != "" {
			http.Error(w, "untrusted proxy", http.StatusBadRequest)
			return
		}
		if c, _ := r.Cookie(CookieName); c != nil {
			http.Error(w, "relay cookie leaked", http.StatusTeapot)
			return
		}
		w.Header().Set("X-Frame-Options", "SAMEORIGIN")
		w.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'self'")
		if r.URL.Path == "/api/websocket" && strings.EqualFold(r.Header.Get("Upgrade"), "websocket") {
			hj, _ := w.(http.Hijacker)
			conn, buf, err := hj.Hijack()
			if err != nil {
				return
			}
			defer conn.Close()
			fmt.Fprint(buf, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
			buf.Flush()
			line, _ := buf.ReadString('\n')
			fmt.Fprint(buf, "echo:"+line)
			buf.Flush()
			return
		}
		fmt.Fprintf(w, "HA %s cookies=%q", r.URL.Path, r.Header.Get("Cookie"))
	}))
}

func newRelay(t *testing.T, target string) (*Relay, *httptest.Server) {
	r := New([]byte("secret-for-tests"), func() Config { return Config{Enabled: true, Target: target} })
	return r, httptest.NewServer(r)
}

func client() *http.Client {
	return &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
}

func TestNoTicketNoAccess(t *testing.T) {
	ha := fakeHA(t)
	defer ha.Close()
	_, srv := newRelay(t, ha.URL)
	defer srv.Close()
	for _, p := range []string{"/", "/lovelace/0", "/api/states", "/auth/authorize"} {
		resp, err := http.Get(srv.URL + p)
		if err != nil {
			t.Fatal(err)
		}
		body, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode != http.StatusUnauthorized || strings.Contains(string(body), "HA ") {
			t.Fatalf("%s without session: %d %s", p, resp.StatusCode, body)
		}
	}
	// forged cookie
	req, _ := http.NewRequest("GET", srv.URL+"/", nil)
	req.AddCookie(&http.Cookie{Name: CookieName, Value: "c1.9999999999.bad"})
	resp, _ := http.DefaultClient.Do(req)
	if resp.StatusCode != http.StatusUnauthorized {
		t.Fatalf("forged cookie: %d", resp.StatusCode)
	}
}

func enter(t *testing.T, srv *httptest.Server, tok string) *http.Response {
	resp, err := client().Get(srv.URL + "/__homeos/enter?t=" + url.QueryEscape(tok))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	return resp
}

func TestTicketSessionAndProxy(t *testing.T) {
	ha := fakeHA(t)
	defer ha.Close()
	r, srv := newRelay(t, ha.URL)
	defer srv.Close()

	resp := enter(t, srv, r.SignTicket(1, "s1", ""))
	if resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != "/" {
		t.Fatalf("enter: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	var sess *http.Cookie
	for _, c := range resp.Cookies() {
		if c.Name == CookieName {
			sess = c
		}
	}
	if sess == nil || !sess.HttpOnly || sess.SameSite != http.SameSiteLaxMode {
		t.Fatalf("session cookie: %+v", sess)
	}

	req, _ := http.NewRequest("GET", srv.URL+"/lovelace/0", nil)
	req.AddCookie(sess)
	req.AddCookie(&http.Cookie{Name: "CF_Authorization", Value: "jwt"})
	req.AddCookie(&http.Cookie{Name: "other", Value: "kept"})
	req.Header.Set("X-Forwarded-For", "1.2.3.4") // as cloudflared sends it
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if resp.StatusCode != 200 || !strings.HasPrefix(string(body), "HA /lovelace/0") {
		t.Fatalf("proxied: %d %s", resp.StatusCode, body)
	}
	if strings.Contains(string(body), "CF_Authorization") || !strings.Contains(string(body), "other=kept") {
		t.Fatalf("cookies forwarded: %s", body)
	}
	if resp.Header.Get("X-Frame-Options") != "" || strings.Contains(resp.Header.Get("Content-Security-Policy"), "frame-ancestors") ||
		resp.Header.Get("Content-Security-Policy") != "default-src 'self'" {
		t.Fatalf("framing headers not removed: %v", resp.Header)
	}

	// WebSocket through the relay
	u, _ := url.Parse(srv.URL)
	conn, err := net.Dial("tcp", u.Host)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	_ = conn.SetDeadline(time.Now().Add(5 * time.Second))
	fmt.Fprintf(conn, "GET /api/websocket HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nCookie: %s=%s\r\n\r\n", u.Host, CookieName, sess.Value)
	br := bufio.NewReader(conn)
	status, _ := br.ReadString('\n')
	if !strings.Contains(status, "101") {
		t.Fatalf("websocket upgrade: %q", status)
	}
	for {
		l, _ := br.ReadString('\n')
		if l == "\r\n" || l == "" {
			break
		}
	}
	fmt.Fprint(conn, "hello\n")
	if got, _ := br.ReadString('\n'); got != "echo:hello\n" {
		t.Fatalf("websocket echo: %q", got)
	}
}

func TestTicketRules(t *testing.T) {
	ha := fakeHA(t)
	defer ha.Close()
	r, srv := newRelay(t, ha.URL)
	defer srv.Close()

	tok := r.SignTicket(1, "s1", "https://home.example.com/?open=hos-homeassistant")
	if resp := enter(t, srv, tok); resp.StatusCode != http.StatusFound || resp.Header.Get("Location") != "https://home.example.com/?open=hos-homeassistant" {
		t.Fatalf("back: %d %s", resp.StatusCode, resp.Header.Get("Location"))
	}
	if resp := enter(t, srv, tok); resp.StatusCode != http.StatusForbidden {
		t.Fatalf("reused ticket: %d", resp.StatusCode)
	}
	// tampered payload
	parts := strings.Split(r.SignTicket(1, "s1", ""), ".")
	if resp := enter(t, srv, parts[0]+"."+parts[1]+"x."+parts[2]); resp.StatusCode != http.StatusForbidden {
		t.Fatalf("tampered: %d", resp.StatusCode)
	}
	// other secret
	other := New([]byte("another"), r.conf)
	if resp := enter(t, srv, other.SignTicket(1, "s1", "")); resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign ticket: %d", resp.StatusCode)
	}
	// expired
	old := r.now
	r.now = func() time.Time { return old().Add(-2 * time.Minute) }
	stale := r.SignTicket(1, "s1", "")
	r.now = old
	if resp := enter(t, srv, stale); resp.StatusCode != http.StatusForbidden {
		t.Fatalf("expired: %d", resp.StatusCode)
	}
}

func TestOffAndPing(t *testing.T) {
	r := New([]byte("s"), func() Config { return Config{} })
	srv := httptest.NewServer(r)
	defer srv.Close()
	resp, _ := http.Get(srv.URL + "/")
	if resp.StatusCode != http.StatusServiceUnavailable {
		t.Fatalf("off: %d", resp.StatusCode)
	}
	req, _ := http.NewRequest("GET", srv.URL+"/__homeos/ping", nil)
	req.Header.Set("Origin", "https://home.example.com")
	resp, _ = http.DefaultClient.Do(req)
	body, _ := io.ReadAll(resp.Body)
	if resp.Header.Get("Access-Control-Allow-Origin") != "https://home.example.com" || resp.Header.Get("Access-Control-Allow-Credentials") != "true" ||
		!strings.Contains(string(body), `"relay":"homeos"`) {
		t.Fatalf("ping: %v %s", resp.Header, body)
	}
}
