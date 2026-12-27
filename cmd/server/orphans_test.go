package main

import (
	"bytes"
	"crypto/ecdh"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/harelay"
	"github.com/boystyle2010/home-os/internal/webpush"
)

// Data of deleted accounts: administrators see every item, and exactly the picked ones
// are deleted. Data of an account that exists cannot be deleted this way.
func TestOrphans(t *testing.T) {
	dir := t.TempDir()
	conn, err := db.Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	mgr, err := auth.NewManager(conn, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	push := webpush.New(conn, mgr, mgr.FirstAdminID)
	saved := `{"1":{"http://a/":{"refresh_token":"mine"}},"7":{"http://a/":{"refresh_token":"left-rt","saved":5},"http://b/":{"refresh_token":"left-rt2"}}}`
	relay := harelay.New([]byte("x"), func() harelay.Config { return harelay.Config{} })
	relay.SetLoginStore(&harelay.LoginStore{Load: func() string { return saved }, Save: func(v string) error { saved = v; return nil }, Key: make([]byte, 32)})
	mux := http.NewServeMux()
	mgr.Register(mux)
	registerOrphans(mux, mgr, conn, push, relay)
	srv := httptest.NewServer(mux)
	defer srv.Close()
	client := func() func(method, path string, body any) (int, map[string]any, string) {
		jar, _ := cookiejar.New(nil)
		c := &http.Client{Jar: jar}
		return func(method, path string, body any) (int, map[string]any, string) {
			t.Helper()
			b, _ := json.Marshal(body)
			req, _ := http.NewRequest(method, srv.URL+path, bytes.NewReader(b))
			req.Header.Set("Content-Type", "application/json")
			resp, err := c.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			defer resp.Body.Close()
			var raw bytes.Buffer
			_, _ = raw.ReadFrom(resp.Body)
			out := map[string]any{}
			_ = json.Unmarshal(raw.Bytes(), &out)
			return resp.StatusCode, out, raw.String()
		}
	}
	admin, user := client(), client()
	admin("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	admin("POST", "/api/users", map[string]string{"username": "kid", "password": "longpassword", "role": "user"})
	user("POST", "/api/auth/login", map[string]string{"username": "kid", "password": "longpassword"})
	for _, call := range []func(string, string, any) (int, map[string]any, string){user, client()} {
		if code, _, _ := call("GET", "/api/orphans", nil); code != 403 && code != 401 {
			t.Fatalf("list open to everybody: %d", code)
		}
		if code, _, _ := call("POST", "/api/orphans/delete", map[string]any{"items": []any{}}); code != 403 && code != 401 {
			t.Fatalf("delete open to everybody: %d", code)
		}
	}

	k, _ := ecdh.P256().GenerateKey(rand.Reader)
	enc := base64.RawURLEncoding.EncodeToString
	for _, id := range []int64{1, 2, 7} {
		if _, err := db.SaveEvent(conn, id, db.Event{Title: "Dentist", Date: "2026-12-30", AllDay: true}); err != nil {
			t.Fatal(err)
		}
		if _, err := db.SaveNote(conn, id, db.Note{Body: "\n  Shopping \nmilk"}); err != nil {
			t.Fatal(err)
		}
		item, _ := db.DecodeClockItem("timer", []byte(`{"durationMs":60000}`))
		if _, err := db.SaveClockItem(conn, id, "timer", "", item); err != nil {
			t.Fatal(err)
		}
		if err := db.SaveSettingsJSON(conn, id, `{"lang":"en"}`); err != nil {
			t.Fatal(err)
		}
		if err := push.Add(id, webpush.Subscription{Endpoint: "https://web.push.apple.com/secret-" + string(rune('0'+id)), Name: "iPhone", P256dh: enc(k.PublicKey().Bytes()), Auth: enc(make([]byte, 16))}); err != nil {
			t.Fatal(err)
		}
	}
	_ = db.SaveSettingsJSON(conn, 0, `{"lang":"vi"}`)

	type group struct {
		UserID int64       `json:"userId"`
		Items  []db.Orphan `json:"items"`
	}
	list := func(raw string) []db.Orphan {
		var out struct{ Groups []group }
		if err := json.Unmarshal([]byte(raw), &out); err != nil {
			t.Fatal(err)
		}
		var all []db.Orphan
		for _, g := range out.Groups {
			if g.UserID != 7 {
				t.Fatalf("lists an account that exists: %s", raw)
			}
			all = append(all, g.Items...)
		}
		return all
	}
	_, _, raw := admin("GET", "/api/orphans", nil)
	items := list(raw)
	titles := map[string]string{}
	for _, o := range items {
		titles[o.Kind] = o.Title
	}
	if len(items) != 7 || titles["event"] != "Dentist" || titles["note"] != "Shopping" || titles["timer"] != "1m0s" || titles["push"] != "iPhone" || !strings.HasPrefix(titles["ha"], "http://") {
		t.Fatalf("list: %s", raw)
	}
	if strings.Contains(raw, "secret-") || strings.Contains(raw, "left-rt") {
		t.Fatalf("shows a secret: %s", raw)
	}

	count := func() (n int) {
		for _, q := range []string{`SELECT COUNT(*) FROM cal_events`, `SELECT COUNT(*) FROM notes`, `SELECT COUNT(*) FROM clock_items`, `SELECT COUNT(*) FROM settings WHERE key LIKE 'ui_config%'`} {
			var c int
			if err := conn.QueryRow(q).Scan(&c); err != nil {
				t.Fatal(err)
			}
			n += c
		}
		d, _ := push.All()
		return n + len(d)
	}
	before := count()
	// An item of an account that exists in the request: nothing at all is deleted.
	mixed := append([]db.Orphan{{UserID: 2, Kind: "settings"}}, items...)
	if code, _, _ := admin("POST", "/api/orphans/delete", map[string]any{"items": mixed}); code != http.StatusConflict || count() != before {
		t.Fatalf("mixed request: %d, %d left of %d", code, count(), before)
	}
	// The database refuses it on its own as well, and knows no other kinds.
	if n, err := db.DeleteOrphans(conn, []db.Orphan{{UserID: 2, Kind: "settings"}, {UserID: 0, Kind: "settings"}}); n != 0 || err != nil || count() != before {
		t.Fatalf("deleted data of an account that exists: %d %v", n, err)
	}
	if _, err := db.DeleteOrphans(conn, append(items[:1:1], db.Orphan{UserID: 7, Kind: "users"})); err == nil || count() != before {
		t.Fatal("unknown kind: something was deleted")
	}

	var pick, rest []db.Orphan
	for _, o := range items {
		if o.Kind == "note" || o.Kind == "push" || o.ID == "http://b/" {
			pick = append(pick, o)
		} else {
			rest = append(rest, o)
		}
	}
	code, out, raw := admin("POST", "/api/orphans/delete", map[string]any{"items": pick})
	if code != 200 || out["deleted"] != 3.0 || count() != before-2 {
		t.Fatalf("pick: %d %s", code, raw)
	}
	if left := list(raw); len(left) != len(rest) {
		t.Fatalf("left: %s", raw)
	}
	if code, out, raw = admin("POST", "/api/orphans/delete", map[string]any{"items": rest}); code != 200 || out["deleted"] != 4.0 || count() != before-5 || len(list(raw)) != 0 {
		t.Fatalf("rest: %d %s", code, raw)
	}
	if o := relay.LoginOwners(); len(o) != 1 || len(o[1]) != 1 {
		t.Fatalf("Home Assistant sign-ins: %v", o)
	}
	var detail string
	if err := conn.QueryRow(`SELECT detail FROM auth_events WHERE kind = 'orphan_delete' ORDER BY id LIMIT 1`).Scan(&detail); err != nil || detail != "3" {
		t.Fatalf("activity log: %q %v", detail, err)
	}
}
