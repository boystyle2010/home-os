package main

import (
	"bytes"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/webpush"
)

// A Clock timer / Calendar alert goes to Bark and to every Web Push device, following the switch.
func TestWithWebPush(t *testing.T) {
	dir := t.TempDir()
	conn, err := db.Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	mgr, err := auth.NewManager(conn, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	var hits atomic.Int32
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits.Add(1)
		w.WriteHeader(http.StatusCreated)
	}))
	defer srv.Close()
	old := webpush.AllowHost
	webpush.AllowHost = func(h string) bool { return h == "127.0.0.1" }
	defer func() { webpush.AllowHost = old }()
	push := webpush.New(conn, mgr, mgr.FirstAdminID)
	push.Client = srv.Client()
	k, _ := ecdh.P256().GenerateKey(rand.Reader)
	enc := base64.RawURLEncoding.EncodeToString
	if err := push.Add(7, webpush.Subscription{Endpoint: srv.URL + "/d1", P256dh: enc(k.PublicKey().Bytes()), Auth: enc(make([]byte, 16))}); err != nil {
		t.Fatal(err)
	}
	conf := serverconf.Notify{Timers: true}
	barkCalls := 0
	bark := func(title, body string) (bool, error) { barkCalls++; return false, nil } // Bark off
	f := withWebPush(push, func() serverconf.Notify { return conf }, func(n serverconf.Notify) bool { return n.Timers }, webpush.KindTimer, "timer", "/?show=clock", bark)

	if sent, err := f(7, "Hết giờ", "5 phút"); !sent || err != nil || hits.Load() != 1 || barkCalls != 1 {
		t.Fatalf("on: sent=%v err=%v hits=%d bark=%d", sent, err, hits.Load(), barkCalls)
	}
	conf.Timers = false // switch off: Bark still asked (it checks its own switch), no push
	if sent, _ := f(7, "Hết giờ", "5 phút"); sent || hits.Load() != 1 {
		t.Fatalf("off: sent=%v hits=%d", sent, hits.Load())
	}
	// Somebody else's timer never reaches this device
	conf.Timers = true
	if sent, _ := f(8, "Hết giờ", "5 phút"); sent || hits.Load() != 1 {
		t.Fatalf("other account: sent=%v hits=%d", sent, hits.Load())
	}
	// Bark failing does not stop the push, and a push that arrived counts as sent
	conf.Timers = true
	g := withWebPush(push, func() serverconf.Notify { return conf }, func(n serverconf.Notify) bool { return n.Timers }, webpush.KindTimer, "timer", "/", func(string, string) (bool, error) {
		return true, errors.New("bark down")
	})
	if sent, err := g(7, "a", "b"); !sent || err == nil || hits.Load() != 2 {
		t.Fatalf("bark error: sent=%v err=%v hits=%d", sent, err, hits.Load())
	}
}

// Two devices of one account, one without Calendar alerts; names and kinds through the API.
func TestWebPushKinds(t *testing.T) {
	dir := t.TempDir()
	conn, err := db.Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	mgr, err := auth.NewManager(conn, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	var mu sync.Mutex
	hits := map[string]int{}
	fake := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		hits[r.URL.Path]++
		mu.Unlock()
		w.WriteHeader(http.StatusCreated)
	}))
	defer fake.Close()
	old := webpush.AllowHost
	webpush.AllowHost = func(h string) bool { return h == "127.0.0.1" }
	defer func() { webpush.AllowHost = old }()
	push := webpush.New(conn, mgr, mgr.FirstAdminID)
	push.Client = fake.Client()
	mux := http.NewServeMux()
	mgr.Register(mux)
	registerWebPush(mux, mgr, conn, push)
	home := httptest.NewServer(mux)
	defer home.Close()

	client := func() func(method, path string, body any) (int, map[string]any) {
		jar, _ := cookiejar.New(nil)
		c := &http.Client{Jar: jar}
		return func(method, path string, body any) (int, map[string]any) {
			raw, _ := json.Marshal(body)
			req, _ := http.NewRequest(method, home.URL+path, bytes.NewReader(raw))
			req.Header.Set("Content-Type", "application/json")
			resp, err := c.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			out := map[string]any{}
			_ = json.NewDecoder(resp.Body).Decode(&out)
			return resp.StatusCode, out
		}
	}
	boss, kid := client(), client()
	if code, r := boss("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"}); code != 200 {
		t.Fatal(code, r)
	}
	boss("POST", "/api/users", map[string]string{"username": "kid", "password": "longpassword", "role": "user"})
	if code, r := kid("POST", "/api/auth/login", map[string]string{"username": "kid", "password": "longpassword"}); code != 200 {
		t.Fatal(code, r)
	}
	enc := base64.RawURLEncoding.EncodeToString
	sub := func(path, name string) map[string]any {
		k, _ := ecdh.P256().GenerateKey(rand.Reader)
		// a browser cannot choose its kinds or its account here
		return map[string]any{"endpoint": fake.URL + path, "p256dh": enc(k.PublicKey().Bytes()), "auth": enc(make([]byte, 16)), "name": name,
			"user": 99, "kinds": map[string]bool{"timers": false, "events": false}}
	}
	for _, p := range []string{"/phone", "/mac"} {
		if code, r := kid("POST", "/api/webpush/subscribe", sub(p, p[1:])); code != 200 {
			t.Fatal(code, r)
		}
	}
	device := func(path string) map[string]any {
		_, r := kid("GET", "/api/webpush", nil)
		for _, d := range r["devices"].([]any) {
			if d := d.(map[string]any); d["endpoint"] == fake.URL+path {
				return d
			}
		}
		t.Fatalf("no device %s: %v", path, r)
		return nil
	}
	if d := device("/phone"); d["timers"] != true || d["events"] != true {
		t.Fatalf("new device: %v", d)
	}
	change := func(who func(string, string, any) (int, map[string]any), body map[string]any) int {
		body["endpoint"] = fake.URL + "/phone"
		code, _ := who("POST", "/api/webpush/device", body)
		return code
	}
	if code := change(kid, map[string]any{"events": false}); code != 200 {
		t.Fatal(code)
	}
	if code := change(kid, map[string]any{"name": "  Điện thoại\n của  Tí "}); code != 200 {
		t.Fatal(code)
	}
	if d := device("/phone"); d["timers"] != true || d["events"] != false || d["name"] != "Điện thoại của Tí" {
		t.Fatalf("after the change: %v", d)
	}
	for _, name := range []string{"", " \n ", strings.Repeat("ạ", 41)} {
		if code := change(kid, map[string]any{"name": name}); code != 400 {
			t.Fatalf("name %q: %d", name, code)
		}
	}
	// Another account, also an administrator, changes nothing and sees only a number
	if code := change(boss, map[string]any{"events": true, "name": "mine"}); code != 404 {
		t.Fatalf("another account: %d", code)
	}
	if code := change(client(), map[string]any{"events": true}); code != 401 {
		t.Fatalf("signed out: %d", code)
	}
	if code, _ := kid("GET", "/api/webpush/counts", nil); code != 403 {
		t.Fatalf("counts for a user: %d", code)
	}
	if _, r := boss("GET", "/api/webpush/counts", nil); len(r) != 1 || r["2"] != 2.0 {
		t.Fatalf("counts: %v", r)
	}
	// Turning notifications on again in the same browser keeps the name and the kinds
	kid("POST", "/api/webpush/subscribe", sub("/phone", "iPhone"))
	if d := device("/phone"); d["events"] != false || d["name"] != "Điện thoại của Tí" {
		t.Fatalf("after turning on again: %v", d)
	}

	conf := func() serverconf.Notify { return serverconf.Notify{Timers: true, Events: true} }
	bark := 0
	send := func(string, string) (bool, error) { bark++; return false, nil }
	timer := withWebPush(push, conf, func(n serverconf.Notify) bool { return n.Timers }, webpush.KindTimer, "timer", "/", send)
	event := withWebPush(push, conf, func(n serverconf.Notify) bool { return n.Events }, webpush.KindEvent, "", "/", send)
	if sent, err := timer(2, "a", "b"); !sent || err != nil || hits["/phone"] != 1 || hits["/mac"] != 1 {
		t.Fatalf("timer: %v %v %v", sent, err, hits)
	}
	if sent, err := event(2, "a", "b"); !sent || err != nil || hits["/phone"] != 1 || hits["/mac"] != 2 {
		t.Fatalf("event: %v %v %v", sent, err, hits)
	}
	if bark != 2 {
		t.Fatalf("Bark asked %d times", bark)
	}
	// "Send test" reaches a device whatever it chose
	kid("POST", "/api/webpush/device", map[string]any{"endpoint": fake.URL + "/phone", "timers": false})
	if code, r := kid("POST", "/api/webpush/test", map[string]any{"endpoint": fake.URL + "/phone"}); code != 200 || hits["/phone"] != 2 {
		t.Fatalf("test: %d %v %v", code, r, hits)
	}
	// The browser moves to another account: nothing of the old choice stays
	boss("POST", "/api/webpush/subscribe", sub("/phone", "Boss phone"))
	if _, r := boss("GET", "/api/webpush", nil); r["devices"].([]any)[0].(map[string]any)["events"] != true || r["devices"].([]any)[0].(map[string]any)["name"] != "Boss phone" {
		t.Fatalf("new owner: %v", r)
	}
}
