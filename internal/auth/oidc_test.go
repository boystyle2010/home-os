package auth

import (
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/coreos/go-oidc/v3/oidc/oidctest"
)

// fakeIdP is a minimal OpenID provider: discovery and keys from oidctest, plus
// a token endpoint that checks PKCE and returns an ID token with the nonce the
// authorization request carried.
type fakeIdP struct {
	srv       *httptest.Server
	key       *rsa.PrivateKey
	mu        sync.Mutex
	nonce     string
	challenge string
	claims    map[string]any
	path      string     // where the sign-in starts ("" = the sign-in screen)
	query     url.Values // what the last sign-in asked the provider
}

func newFakeIdP(t *testing.T) *fakeIdP {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	f := &fakeIdP{key: key}
	disc := &oidctest.Server{PublicKeys: []oidctest.PublicKey{{PublicKey: key.Public(), KeyID: "k1", Algorithm: oidc.RS256}}}
	mux := http.NewServeMux()
	mux.Handle("/.well-known/openid-configuration", disc)
	mux.Handle("/keys", disc)
	mux.HandleFunc("POST /token", func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		sum := sha256.Sum256([]byte(r.Form.Get("code_verifier")))
		f.mu.Lock()
		defer f.mu.Unlock()
		if r.Form.Get("code") != "good-code" || base64.RawURLEncoding.EncodeToString(sum[:]) != f.challenge {
			http.Error(w, `{"error":"invalid_grant"}`, http.StatusBadRequest)
			return
		}
		c := map[string]any{"iss": f.srv.URL, "aud": "home-os", "exp": time.Now().Add(time.Hour).Unix(), "iat": time.Now().Unix(), "nonce": f.nonce}
		for k, v := range f.claims {
			c[k] = v
		}
		raw, _ := json.Marshal(c)
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"access_token":"at","token_type":"Bearer","expires_in":3600,"id_token":%q}`, oidctest.SignIDToken(key, "k1", oidc.RS256, string(raw)))
	})
	f.srv = httptest.NewServer(mux)
	disc.SetIssuer(f.srv.URL)
	t.Cleanup(f.srv.Close)
	return f
}

// signIn runs the browser side of the flow and returns where Home OS sent it.
func (f *fakeIdP) signIn(t *testing.T, c *client, claims map[string]any) string {
	t.Helper()
	path := f.path
	if path == "" {
		path = "/api/auth/oidc/login?remember=1"
	}
	res, err := c.c.Get(c.srv.URL + path)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	loc, err := url.Parse(res.Header.Get("Location"))
	if err != nil || !strings.HasPrefix(loc.String(), f.srv.URL+"/auth") {
		t.Fatalf("login did not redirect to the provider: %d %s", res.StatusCode, res.Header.Get("Location"))
	}
	q := loc.Query()
	f.query = q
	if q.Get("code_challenge_method") != "S256" || q.Get("nonce") == "" || q.Get("state") == "" {
		t.Fatalf("missing PKCE/nonce/state: %v", q)
	}
	f.mu.Lock()
	f.nonce, f.challenge, f.claims = q.Get("nonce"), q.Get("code_challenge"), claims
	f.mu.Unlock()
	cb, _ := url.Parse(q.Get("redirect_uri"))
	cb.RawQuery = url.Values{"code": {"good-code"}, "state": {q.Get("state")}}.Encode()
	res, err = c.c.Get(cb.String())
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	return res.Header.Get("Location")
}

func TestOIDCSignIn(t *testing.T) {
	m, srv := newServer(t)
	idp := newFakeIdP(t)
	admin := newClient(t, srv)
	admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})

	cfg := map[string]any{"enabled": true, "provider": "authentik", "label": "Authentik", "issuer": idp.srv.URL, "clientId": "home-os", "clientSecret": "s3cret"}
	if code, r := admin.do("PUT", "/api/auth/oidc/config", cfg); code != 200 || r["hasSecret"] != true {
		t.Fatalf("save config: %d %v", code, r)
	}
	if raw := m.oidc.config().ClientSecret; raw == "" || strings.Contains(raw, "s3cret") {
		t.Fatal("client secret must be stored encrypted")
	}
	if s := newClient(t, srv).status(); s["oidc"].(map[string]any)["label"] != "Authentik" {
		t.Fatalf("public SSO info: %v", s["oidc"])
	}

	// No account and no auto-create: refused.
	c := newClient(t, srv)
	if loc := idp.signIn(t, c, map[string]any{"sub": "u1", "email": "mai@example.com", "email_verified": true}); loc != "/?sso_error=sso_no_account" {
		t.Fatalf("expected sso_no_account, got %s", loc)
	}

	// Auto-create makes a user account.
	cfg["autoCreate"] = true
	cfg["clientSecret"] = "" // keep the stored one
	admin.do("PUT", "/api/auth/oidc/config", cfg)
	if loc := idp.signIn(t, c, map[string]any{"sub": "u1", "email": "mai@example.com", "email_verified": true, "preferred_username": "mai"}); loc != "/" {
		t.Fatalf("auto-create sign in: %s", loc)
	}
	s := c.status()
	if s["authenticated"] != true || s["user"].(map[string]any)["username"] != "mai" || s["user"].(map[string]any)["role"] != "user" {
		t.Fatalf("after SSO: %v", s)
	}
	// Same subject again: the same account.
	c2 := newClient(t, srv)
	idp.signIn(t, c2, map[string]any{"sub": "u1", "preferred_username": "other"})
	if c2.status()["user"].(map[string]any)["username"] != "mai" {
		t.Fatal("SSO subject not linked to its account")
	}

	// Link by verified email to an existing password account.
	cfg["autoCreate"], cfg["linkByEmail"] = false, true
	admin.do("PUT", "/api/auth/oidc/config", cfg)
	c3 := newClient(t, srv)
	if loc := idp.signIn(t, c3, map[string]any{"sub": "u2", "email": "BOSS", "email_verified": false}); loc != "/?sso_error=sso_no_account" {
		t.Fatalf("unverified email must not link: %s", loc)
	}
	if loc := idp.signIn(t, c3, map[string]any{"sub": "u2", "email": "boss", "email_verified": true}); loc != "/" || c3.status()["user"].(map[string]any)["username"] != "boss" {
		t.Fatalf("link by email: %s", loc)
	}

	// Group restriction.
	cfg["allowedGroups"] = []string{"home-admins"}
	admin.do("PUT", "/api/auth/oidc/config", cfg)
	if loc := idp.signIn(t, newClient(t, srv), map[string]any{"sub": "u1", "groups": []string{"family"}}); loc != "/?sso_error=sso_not_allowed" {
		t.Fatalf("group check: %s", loc)
	}

	// A callback without the browser's state cookie is refused.
	if code, _ := newClient(t, srv).do("GET", "/api/auth/oidc/callback?state=x&code=good-code", nil); code != http.StatusFound {
		t.Fatal("callback without state should redirect with an error")
	}
	// Non-admins cannot read the SSO config.
	if code, _ := c.do("GET", "/api/auth/oidc/config", nil); code != 403 {
		t.Fatalf("user read SSO config: %d", code)
	}
}
