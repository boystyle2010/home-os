package main

import (
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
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
	f := withWebPush(push, func() serverconf.Notify { return conf }, func(n serverconf.Notify) bool { return n.Timers }, "timer", "/?show=clock", bark)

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
	g := withWebPush(push, func() serverconf.Notify { return conf }, func(n serverconf.Notify) bool { return n.Timers }, "timer", "/", func(string, string) (bool, error) {
		return true, errors.New("bark down")
	})
	if sent, err := g(7, "a", "b"); !sent || err == nil || hits.Load() != 2 {
		t.Fatalf("bark error: sent=%v err=%v hits=%d", sent, err, hits.Load())
	}
}
