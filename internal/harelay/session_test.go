package harelay

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

// The relay cookie ends with the Home OS session it came from, and so does a
// connection that is already open.
func TestRelayFollowsHomeOSSession(t *testing.T) {
	t.Run("at the next check", func(t *testing.T) { followSession(t, 20*time.Millisecond, func(*Relay) {}) })
	// Locking does not wait for the next check.
	t.Run("at once", func(t *testing.T) { followSession(t, time.Hour, (*Relay).Recheck) })
}

func followSession(t *testing.T, recheck time.Duration, end func(*Relay)) {
	ha := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/api/websocket" {
			fmt.Fprint(w, "HA")
			return
		}
		conn, buf, err := w.(http.Hijacker).Hijack()
		if err != nil {
			return
		}
		defer conn.Close()
		fmt.Fprint(buf, "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n")
		buf.Flush()
		_, _ = io.Copy(io.Discard, buf) // stays open until the relay closes it
	}))
	defer ha.Close()
	r, srv := newRelay(t, ha.URL)
	defer srv.Close()
	r.recheck = recheck
	var ended atomic.Bool
	r.SetSessionCheck(func(user int64, session string) bool { return user == 1 && session == "s1" && !ended.Load() })

	var ck *http.Cookie
	for _, c := range enter(t, srv, r.SignTicket(1, "s1", "")).Cookies() {
		if c.Name == CookieName {
			ck = c
		}
	}
	get := func(c *http.Cookie) int {
		req, _ := http.NewRequest("GET", srv.URL+"/", nil)
		req.AddCookie(c)
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		return resp.StatusCode
	}
	if get(ck) != 200 {
		t.Fatal("signed in, but refused")
	}
	// The session is part of what is signed; the cookie of 0.19 names none.
	exp := fmt.Sprint(time.Now().Add(time.Hour).Unix())
	for _, v := range []string{strings.Replace(ck.Value, ".s1.", ".s2.", 1), "c2.1." + exp + "." + r.mac("c2.1."+exp)} {
		if get(&http.Cookie{Name: CookieName, Value: v}) != http.StatusUnauthorized {
			t.Fatalf("accepted %s", v)
		}
	}

	u, _ := url.Parse(srv.URL)
	conn, err := net.Dial("tcp", u.Host)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	fmt.Fprintf(conn, "GET /api/websocket HTTP/1.1\r\nHost: %s\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nCookie: %s=%s\r\n\r\n", u.Host, CookieName, ck.Value)
	br := bufio.NewReader(conn)
	for l := ""; l != "\r\n"; {
		if l, err = br.ReadString('\n'); err != nil {
			t.Fatal(err)
		}
	}
	_ = conn.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
	if _, err := br.ReadByte(); err == nil || err == io.EOF {
		t.Fatalf("cut while signed in: %v", err)
	}
	r.Recheck() // somebody else locked: this connection stays
	_ = conn.SetReadDeadline(time.Now().Add(150 * time.Millisecond))
	if _, err := br.ReadByte(); err == nil || err == io.EOF {
		t.Fatalf("cut by another session: %v", err)
	}
	ended.Store(true)
	end(r)
	if get(ck) != http.StatusUnauthorized {
		t.Fatal("still in after the Home OS session ended")
	}
	_ = conn.SetReadDeadline(time.Now().Add(5 * time.Second))
	if _, err := br.ReadByte(); err != io.EOF {
		t.Fatalf("the open connection was not cut: %v", err)
	}
}

// Without a usable key nothing is written as plain text.
func TestNoKeyNoPlainText(t *testing.T) {
	p := t.TempDir() + "/ha-relay.key"
	if err := os.WriteFile(p, []byte("broken"), 0o600); err != nil {
		t.Fatal(err)
	}
	if LoadKeyFile(p) != nil {
		t.Fatal("used a broken key")
	}
	if b, _ := os.ReadFile(p); string(b) != "broken" {
		t.Fatal("replaced the key file")
	}
	saved := ""
	store := &LoginStore{Load: func() string { return saved }, Save: func(v string) error { saved = v; return nil }}
	r := New([]byte("secret-for-tests"), func() Config { return Config{Enabled: true, Target: "http://ha", Remember: true} })
	r.SetLoginStore(store)
	add := func() {
		r.updateLogins(1, func(m map[string]savedLogin) bool {
			m["http://a/"] = savedLogin{RefreshToken: "secret-rt"}
			return true
		})
	}
	add()
	if strings.Contains(saved, "secret-rt") {
		t.Fatalf("stored as plain text: %s", saved)
	}
	// Sealed sign-ins stay for the day the key file is back.
	saved = "v1:sealed-with-the-lost-key"
	add()
	if saved != "v1:sealed-with-the-lost-key" {
		t.Fatalf("overwritten: %q", saved)
	}
	// Plain text of an older version: sealed with a key, forgotten without one.
	old := `{"1":{"http://a/":{"refresh_token":"old-plain","saved":5}}}`
	saved = old
	if done, err := store.SealStored(); !done || err != nil || saved != "" {
		t.Fatalf("no key: %v %v %q", done, err, saved)
	}
	saved, store.Key = old, make([]byte, 32)
	if done, err := store.SealStored(); !done || err != nil || strings.Contains(saved, "old-plain") || !r.HasLogin(1) {
		t.Fatalf("key: %v %v %q", done, err, saved)
	}
	r.ForgetUser(2)
	if !r.HasLogin(1) {
		t.Fatal("forgot somebody else's sign-in")
	}
	r.ForgetUser(1)
	if saved != "" {
		t.Fatalf("deleted account: %q", saved)
	}
}
