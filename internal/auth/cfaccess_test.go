package auth

import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"math/big"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

const team = "boystyle2010.cloudflareaccess.com"

type signer struct {
	key *rsa.PrivateKey
	kid string
}

func (s signer) token(t *testing.T, claims map[string]any) string {
	t.Helper()
	enc := func(v any) string {
		b, _ := json.Marshal(v)
		return base64.RawURLEncoding.EncodeToString(b)
	}
	head := enc(map[string]string{"alg": "RS256", "kid": s.kid, "typ": "JWT"})
	body := enc(claims)
	sum := sha256.Sum256([]byte(head + "." + body))
	sig, err := rsa.SignPKCS1v15(rand.Reader, s.key, crypto.SHA256, sum[:])
	if err != nil {
		t.Fatal(err)
	}
	return head + "." + body + "." + base64.RawURLEncoding.EncodeToString(sig)
}

func setup(t *testing.T, aud string) (*CFAccess, signer, signer) {
	t.Helper()
	good, _ := rsa.GenerateKey(rand.Reader, 2048)
	evil, _ := rsa.GenerateKey(rand.Reader, 2048)
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = json.NewEncoder(w).Encode(map[string]any{"keys": []map[string]string{{
			"kid": "k1", "kty": "RSA", "alg": "RS256",
			"n": base64.RawURLEncoding.EncodeToString(good.N.Bytes()),
			"e": base64.RawURLEncoding.EncodeToString(big.NewInt(int64(good.E)).Bytes()),
		}}})
	}))
	t.Cleanup(srv.Close)
	cf := NewCFAccess("https://"+team+"/", aud)
	cf.certsURL = srv.URL
	return cf, signer{good, "k1"}, signer{evil, "k1"}
}

func claims(mod func(map[string]any)) map[string]any {
	c := map[string]any{
		"iss":   "https://" + team,
		"aud":   []string{"app-aud-123"},
		"exp":   time.Now().Add(time.Hour).Unix(),
		"nbf":   time.Now().Add(-time.Minute).Unix(),
		"email": "me@example.com",
	}
	if mod != nil {
		mod(c)
	}
	return c
}

func TestCFAccessVerify(t *testing.T) {
	cf, good, evil := setup(t, "app-aud-123")
	if id, err := cf.Verify(good.token(t, claims(nil))); err != nil || id != "me@example.com" {
		t.Fatalf("valid token rejected: %v %q", err, id)
	}
	bad := map[string]string{
		"forged signature": evil.token(t, claims(nil)),
		"other team":       good.token(t, claims(func(c map[string]any) { c["iss"] = "https://attacker.cloudflareaccess.com" })),
		"expired":          good.token(t, claims(func(c map[string]any) { c["exp"] = time.Now().Add(-time.Hour).Unix() })),
		"other app (aud)":  good.token(t, claims(func(c map[string]any) { c["aud"] = []string{"another-app"} })),
		"garbage":          "not.a.jwt",
		"unsigned":         "eyJhbGciOiJub25lIn0.eyJlbWFpbCI6ImEifQ.",
	}
	for name, tok := range bad {
		if _, err := cf.Verify(tok); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
}

func TestCFAccessNoAudienceConfigured(t *testing.T) {
	cf, good, _ := setup(t, "")
	if _, err := cf.Verify(good.token(t, claims(func(c map[string]any) { c["aud"] = "any" }))); err != nil {
		t.Fatalf("aud should not be checked when unset: %v", err)
	}
}

func newManager(t *testing.T, cf *CFAccess) *Manager {
	t.Helper()
	conn, err := db.Init(filepath.Join(t.TempDir()))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = conn.Close() })
	m, err := NewManager(conn, cf, t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	return m
}

func TestSpoofedEmailHeaderDoesNotBypassSignIn(t *testing.T) {
	cf, good, _ := setup(t, "")
	for _, mgr := range []*Manager{newManager(t, nil), newManager(t, cf)} {
		r := httptest.NewRequest(http.MethodGet, "/api/apps", nil)
		r.Header.Set("Cf-Access-Authenticated-User-Email", "attacker@example.com")
		if mgr.Status(r).Authenticated {
			t.Fatal("forged Cf-Access-Authenticated-User-Email header bypassed sign-in")
		}
	}

	// A signed Access token is recognised, but on its own it opens nothing.
	mgr := newManager(t, cf)
	r := httptest.NewRequest(http.MethodGet, "/api/apps", nil)
	r.Header.Set("Cf-Access-Jwt-Assertion", good.token(t, claims(nil)))
	st := mgr.Status(r)
	if st.Authenticated || st.SSOEmail != "me@example.com" || st.SSOTeam != team {
		t.Fatalf("Access token alone must not open Home OS: %+v", st)
	}
}

// Cloudflare Access: the first account must still be created; afterwards Access
// signs in the account with its email, and sign-out sticks.
func TestCFAccessSignsInLinkedAccount(t *testing.T) {
	cf, good, _ := setup(t, "")
	m := newManager(t, cf)
	mux := http.NewServeMux()
	m.Register(mux)
	tok := good.token(t, claims(nil))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Set("Cf-Access-Jwt-Assertion", tok) // as Cloudflare would on every request
		mux.ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)

	c := newClient(t, srv)
	if s := c.status(); s["setup"] != true || s["authenticated"] != false {
		t.Fatalf("Access must not skip creating the first account: %v", s)
	}
	if code, _ := c.do("GET", "/api/account", nil); code != 401 {
		t.Fatalf("API open before setup: %d", code)
	}
	c.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	if u, _ := m.st.userByName("boss"); u.Email != "me@example.com" {
		t.Fatalf("admin created through Access should keep its email, got %q", u.Email)
	}

	other := newClient(t, srv) // a new browser behind the same Access identity
	if s := other.status(); s["authenticated"] != true || s["user"].(map[string]any)["username"] != "boss" {
		t.Fatalf("Access should sign in the linked account: %v", s)
	}
	if code, _ := other.do("GET", "/api/account", nil); code != 200 {
		t.Fatalf("auto sign-in session not usable: %d", code)
	}
	other.do("POST", "/api/auth/logout", nil)
	if s := other.status(); s["signedIn"] != false {
		t.Fatalf("sign-out should stick under Access: %v", s)
	}
	other.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword"})
	if s := other.status(); s["authenticated"] != true {
		t.Fatalf("password sign-in after sign-out: %v", s)
	}
}

// Cloudflare Access stands in for the password only: an account with a PIN is
// signed in locked, and a PIN lockout is not undone by Access signing it back in.
func TestCFAccessStillAsksForThePIN(t *testing.T) {
	cf, good, _ := setup(t, "")
	m := newManager(t, cf)
	mux := http.NewServeMux()
	m.Register(mux)
	tok := good.token(t, claims(nil))
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		r.Header.Set("Cf-Access-Jwt-Assertion", tok)
		mux.ServeHTTP(w, r)
	}))
	t.Cleanup(srv.Close)

	admin := newClient(t, srv)
	admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	if code, _ := admin.do("PUT", "/api/account/pin", map[string]string{"password": "longpassword", "pin": "2468"}); code != 200 {
		t.Fatalf("set PIN: %d", code)
	}

	b := newClient(t, srv) // a new browser behind Access
	if s := b.status(); s["signedIn"] != true || s["locked"] != true || s["authenticated"] != false {
		t.Fatalf("Access sign-in must still ask for the PIN: %v", s)
	}
	if code, _ := b.do("GET", "/api/account", nil); code != 401 {
		t.Fatalf("API open before the PIN: %d", code)
	}
	if code, _ := b.do("POST", "/api/auth/pin", map[string]string{"pin": "2468"}); code != 200 {
		t.Fatalf("PIN after Access sign-in: %d", code)
	}
	if s := b.status(); s["authenticated"] != true {
		t.Fatalf("PIN should unlock: %v", s)
	}

	// Five wrong PINs on another browser: Access must not sign it straight back in.
	x := newClient(t, srv)
	x.status()
	for i := 0; i < maxPinFailures; i++ {
		x.do("POST", "/api/auth/pin", map[string]string{"pin": "0000"})
	}
	if s := x.status(); s["signedIn"] != false {
		t.Fatalf("after a PIN lockout Access must not sign in again: %v", s)
	}
	if s := newClient(t, srv).status(); s["signedIn"] != false {
		t.Fatalf("lockout must hold for new browsers too: %v", s)
	}
	x.do("POST", "/api/auth/login", map[string]any{"username": "boss", "password": "longpassword"})
	if s := newClient(t, srv).status(); s["signedIn"] != true || s["locked"] != true {
		t.Fatalf("a password sign-in lifts the block: %v", s)
	}
}
