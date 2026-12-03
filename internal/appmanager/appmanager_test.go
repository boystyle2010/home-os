package appmanager

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func fakeAppManager(t *testing.T, calls *[]string) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*calls = append(*calls, r.Method+" "+r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer amp_good" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		if r.Header.Get("Origin") != "" {
			t.Error("server-to-server call must not send Origin")
		}
		switch {
		case r.URL.Path == "/api/apps":
			_ = json.NewEncoder(w).Encode(map[string]any{
				"app_version": "0.27.0",
				"apps": []map[string]any{
					{"name": "jellyfin", "title": "Jellyfin", "status": "running", "version": "10.9", "remote_version": "10.10", "has_update": true, "can_update": true, "auto_hold": map[string]any{"code": "wait"}},
					{"name": "uptime-kuma", "title": "Uptime Kuma", "status": "running", "has_update": false, "can_update": true, "auto_hold": nil},
				},
			})
		case r.URL.Path == "/api/apps/jellyfin/update":
			w.WriteHeader(http.StatusAccepted)
			_ = json.NewEncoder(w).Encode(map[string]any{"id": "abc123", "status": "running"})
		case r.URL.Path == "/api/jobs/abc123":
			_ = json.NewEncoder(w).Encode(map[string]any{"id": "abc123", "status": "success", "log": strings.Repeat("x", 100)})
		case strings.HasSuffix(r.URL.Path, "/restart"):
			_ = json.NewEncoder(w).Encode(map[string]any{"ok": true})
		default:
			w.WriteHeader(http.StatusNotFound)
			_, _ = w.Write([]byte(`{"detail":"App not found"}`))
		}
	}))
}

func TestStatusActionsAndErrors(t *testing.T) {
	var calls []string
	srv := fakeAppManager(t, &calls)
	defer srv.Close()
	c := New()
	ctx := context.Background()

	st := c.Status(ctx, srv.URL, "amp_good", time.Minute)
	if !st.OK || st.Updates != 1 || len(st.Apps) != 2 || st.Version != "0.27.0" || st.Apps[0].AutoHold != "wait" {
		t.Fatalf("unexpected status %+v", st)
	}
	c.Status(ctx, srv.URL, "amp_good", time.Minute)
	if len(calls) != 1 {
		t.Fatalf("status should be cached, calls=%v", calls)
	}

	job, err := c.Action(ctx, srv.URL, "amp_good", "jellyfin", "update")
	if err != nil || job["id"] != "abc123" {
		t.Fatalf("update: %v %v", job, err)
	}
	j, err := c.Job(ctx, srv.URL, "amp_good", "abc123")
	if err != nil || j["status"] != "success" || j["log"] != nil {
		t.Fatalf("job: %v %v", j, err)
	}
	if _, err := c.Action(ctx, srv.URL, "amp_good", "jellyfin", "restart"); err != nil {
		t.Fatal(err)
	}
	if _, err := c.Action(ctx, srv.URL, "amp_good", "../etc", "restart"); err == nil {
		t.Fatal("bad name accepted")
	}
	if _, err := c.Action(ctx, srv.URL, "amp_good", "jellyfin", "kill"); err == nil {
		t.Fatal("kill must not be allowed")
	}
	if _, err := c.Job(ctx, srv.URL, "amp_good", "../x"); err == nil {
		t.Fatal("bad job id accepted")
	}
	_, err = c.Action(ctx, srv.URL, "amp_good", "ghost", "start")
	if err == nil || !strings.Contains(err.Error(), "App not found") {
		t.Fatalf("detail not passed through: %v", err)
	}

	bad := c.Status(ctx, srv.URL, "amp_bad", 0)
	if bad.OK || !strings.Contains(bad.Error, "token") {
		t.Fatalf("bad token: %+v", bad)
	}
	none := c.Status(ctx, "", "", 0)
	if none.Configured || none.OK {
		t.Fatalf("unconfigured: %+v", none)
	}
}

func TestSignTicket(t *testing.T) {
	now := time.Unix(1800000000, 0)
	tk := SignTicket("hos_secret-code-1234567890", "homeos", now)
	parts := strings.Split(tk, ".")
	if len(parts) != 3 || parts[0] != "v1" {
		t.Fatalf("ticket %q", tk)
	}
	mac := hmac.New(sha256.New, []byte("hos_secret-code-1234567890"))
	mac.Write([]byte("v1." + parts[1]))
	if base64.RawURLEncoding.EncodeToString(mac.Sum(nil)) != parts[2] {
		t.Fatal("bad signature")
	}
	raw, _ := base64.RawURLEncoding.DecodeString(parts[1])
	var p struct {
		Iss   string `json:"iss"`
		Iat   int64  `json:"iat"`
		Exp   int64  `json:"exp"`
		Nonce string `json:"nonce"`
	}
	if err := json.Unmarshal(raw, &p); err != nil || p.Iss != "homeos" || p.Exp-p.Iat != 60 || len(p.Nonce) != 36 {
		t.Fatalf("payload %s", raw)
	}
	if SignTicket("hos_secret-code-1234567890", "homeos", now) == tk {
		t.Fatal("nonce must differ")
	}
	for in, want := range map[string]string{"/?embed=homeos&app=x": "/?embed=homeos&app=x", "//evil.com": "/", "https://x": "/", "/api/tokens": "/", "": "/", "/\\evil": "/"} {
		if got := SafeNext(in); got != want {
			t.Errorf("SafeNext(%q) = %q", in, got)
		}
	}
}
