package harelay

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
)

// fakeHAAuth answers /auth/token like Home Assistant (gzipped) and serves an HTML page.
func fakeHAAuth(t *testing.T) *httptest.Server {
	return httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/auth/token":
			_ = r.ParseMultipartForm(1 << 20)
			if r.Form.Get("grant_type") == "refresh_token" && r.Form.Get("refresh_token") == "dead" {
				http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			w.Header().Set("Content-Encoding", "gzip")
			z := gzip.NewWriter(w)
			_ = json.NewEncoder(z).Encode(map[string]any{"access_token": "acc", "refresh_token": "rt-" + r.Form.Get("code"), "expires_in": 1800, "token_type": "Bearer"})
			z.Close()
		default:
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			io.WriteString(w, "<!DOCTYPE html><html><head><title>HA</title></head><body></body></html>")
		}
	}))
}

func TestRememberLogin(t *testing.T) {
	ha := fakeHAAuth(t)
	defer ha.Close()
	saved := ""
	remember := true
	r := New([]byte("secret-for-tests"), func() Config { return Config{Enabled: true, Target: ha.URL, Remember: remember} })
	store := &LoginStore{Load: func() string { return saved }, Save: func(v string) error { saved = v; return nil }, Key: make([]byte, 32)}
	r.SetLoginStore(store)
	plain := func() string { return store.open(saved) }
	srv := httptest.NewServer(r)
	defer srv.Close()
	var sess *http.Cookie
	for _, c := range enter(t, srv, r.SignTicket(1, "s1", "")).Cookies() {
		if c.Name == CookieName {
			sess = c
		}
	}
	do := func(method, path string, form url.Values, withSession bool) (int, string) {
		var body io.Reader
		if form != nil {
			body = strings.NewReader(form.Encode())
		}
		req, _ := http.NewRequest(method, srv.URL+path, body)
		if form != nil {
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		}
		req.Header.Set("Accept", "text/html,*/*")
		if withSession {
			req.AddCookie(sess)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		return resp.StatusCode, string(b)
	}
	client := srv.URL + "/"

	// nothing remembered yet: the page is untouched
	if _, page := do("GET", "/", nil, true); strings.Contains(page, "restore.js") {
		t.Fatal("restore script added without a saved login")
	}
	// sign-in: the browser still gets the token answer, the relay keeps the refresh token
	code, body := do("POST", "/auth/token", url.Values{"grant_type": {"authorization_code"}, "code": {"c1"}, "client_id": {client}}, true)
	if code != 200 || !strings.Contains(body, `"refresh_token":"rt-c1"`) {
		t.Fatalf("token answer: %d %s", code, body)
	}
	if !strings.Contains(plain(), "rt-c1") || !r.HasLogin(1) {
		t.Fatalf("not remembered: %q", saved)
	}
	_, page := do("GET", "/", nil, true)
	if !strings.Contains(page, "<head>"+noScrollbarStyle+`<script src="/__homeos/restore.js"></script><title>`) {
		t.Fatalf("restore script not added: %s", page)
	}
	if _, js := do("GET", PathPrefix+"restore.js", nil, true); !strings.Contains(js, `"rt-c1"`) || !strings.Contains(js, "__tokenCache") {
		t.Fatalf("restore script: %s", js)
	}
	// no relay session: no token
	if _, js := do("GET", PathPrefix+"restore.js", nil, false); strings.Contains(js, "rt-c1") {
		t.Fatal("token given without a relay session")
	}
	// signing out in Home Assistant forgets it
	do("POST", "/auth/token", url.Values{"action": {"revoke"}, "token": {"rt-c1"}}, true)
	if r.HasLogin(1) {
		t.Fatalf("still remembered after sign-out: %q", saved)
	}
	// a refresh token Home Assistant refuses is forgotten too
	saved = `{"1":{"` + client + `":{"refresh_token":"dead"}}}`
	do("POST", "/auth/token", url.Values{"grant_type": {"refresh_token"}, "refresh_token": {"dead"}, "client_id": {client}}, true)
	if r.HasLogin(1) {
		t.Fatalf("refused token still remembered: %q", saved)
	}
	// the Home Assistant frontend posts FormData (multipart)
	var mb bytes.Buffer
	mw := multipart.NewWriter(&mb)
	for k, v := range map[string]string{"grant_type": "authorization_code", "code": "m1", "client_id": client} {
		_ = mw.WriteField(k, v)
	}
	mw.Close()
	req, _ := http.NewRequest("POST", srv.URL+"/auth/token", &mb)
	req.Header.Set("Content-Type", mw.FormDataContentType())
	req.AddCookie(sess)
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if !strings.Contains(plain(), "rt-m1") {
		t.Fatalf("multipart sign-in not remembered: %q", saved)
	}
	// setting off: nothing kept, ForgetLogins clears
	remember = false
	do("POST", "/auth/token", url.Values{"grant_type": {"authorization_code"}, "code": {"c2"}, "client_id": {client}}, true)
	if strings.Contains(plain(), "rt-c2") {
		t.Fatal("remembered while turned off")
	}
	saved = `{"x":{"refresh_token":"y"}}`
	r.ForgetLogins()
	if saved != "" {
		t.Fatalf("ForgetLogins: %q", saved)
	}
}

func TestThemeFirstPaint(t *testing.T) {
	ha := fakeHAAuth(t)
	defer ha.Close()
	r := New([]byte("secret-for-tests"), func() Config { return Config{Enabled: true, Target: ha.URL} })
	srv := httptest.NewServer(r)
	defer srv.Close()
	resp, err := client().Get(srv.URL + PathPrefix + "enter?theme=dark&t=" + url.QueryEscape(r.SignTicket(1, "s1", "")))
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	var cookies []*http.Cookie
	for _, c := range resp.Cookies() {
		if c.Name == CookieName || c.Name == ThemeCookie {
			cookies = append(cookies, c)
		}
	}
	if len(cookies) != 2 {
		t.Fatalf("cookies: %+v", resp.Cookies())
	}
	get := func(path string) string {
		req, _ := http.NewRequest("GET", srv.URL+path, nil)
		req.Header.Set("Accept", "text/html")
		for _, c := range cookies {
			req.AddCookie(c)
		}
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		b, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		return string(b)
	}
	page := get("/")
	if !strings.Contains(page, "#ha-launch-screen{background-color:var(--primary-background-color,#111)") || !strings.Contains(page, "restore.js") {
		t.Fatalf("dark first paint missing: %s", page)
	}
	if js := get(PathPrefix + "restore.js"); !strings.Contains(js, `var th="dark"`) || !strings.Contains(js, "selectedTheme") {
		t.Fatalf("restore script: %s", js)
	}
}

func TestSealedLogins(t *testing.T) {
	saved := `{"http://a:8124/":{"refresh_token":"old-plain","saved":5}}` // stored by 0.9.1 / 0.9.2
	key := make([]byte, 32)
	for i := range key {
		key[i] = byte(i)
	}
	r := New([]byte("secret-for-tests"), func() Config { return Config{Enabled: true, Target: "http://ha", Remember: true} })
	store := &LoginStore{Load: func() string { return saved }, Save: func(v string) error { saved = v; return nil }, Key: key}
	r.SetLoginStore(store)

	// plain JSON from older versions is still read
	if l := r.Logins(0); len(l) != 1 || l[0].Address != "http://a:8124/" {
		t.Fatalf("legacy logins = %+v", l)
	}
	// the next save seals it: no token in the stored text
	r.updateLogins(0, func(m map[string]savedLogin) bool {
		m["https://b/"] = savedLogin{RefreshToken: "secret-rt", Saved: 9}
		return true
	})
	if !strings.HasPrefix(saved, sealPrefix) || strings.Contains(saved, "secret-rt") || strings.Contains(saved, "old-plain") {
		t.Fatalf("not sealed: %q", saved)
	}
	if l := r.Logins(0); len(l) != 2 || l[0].Address != "https://b/" {
		t.Fatalf("logins = %+v", l)
	}
	// wrong key: nothing readable (sign in again), never an error
	store.Key = make([]byte, 32)
	if r.HasLogin(0) {
		t.Fatal("read with the wrong key")
	}
	store.Key = key
	if !r.ForgetLogin(0, "https://b/") || r.ForgetLogin(0, "https://b/") {
		t.Fatal("ForgetLogin")
	}
	if l := r.Logins(0); len(l) != 1 {
		t.Fatalf("after forget one: %+v", l)
	}
	r.ForgetLogin(0, "http://a:8124/")
	if saved != "" {
		t.Fatalf("empty map should store nothing, got %q", saved)
	}
}

func TestLoadKeyFile(t *testing.T) {
	p := t.TempDir() + "/k"
	k1 := LoadKeyFile(p)
	if len(k1) != 32 || !bytes.Equal(k1, LoadKeyFile(p)) {
		t.Fatal("key not created / not stable")
	}
}
