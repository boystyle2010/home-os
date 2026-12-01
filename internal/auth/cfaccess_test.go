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
	m, err := NewManager(conn, cf)
	if err != nil {
		t.Fatal(err)
	}
	if err := m.SetPIN("1234"); err != nil {
		t.Fatal(err)
	}
	return m
}

func TestSpoofedEmailHeaderDoesNotBypassPIN(t *testing.T) {
	cf, good, _ := setup(t, "")
	for _, mgr := range []*Manager{newManager(t, nil), newManager(t, cf)} {
		r := httptest.NewRequest(http.MethodGet, "/api/apps", nil)
		r.Header.Set("Cf-Access-Authenticated-User-Email", "attacker@example.com")
		if mgr.Status(r).Authenticated {
			t.Fatal("forged Cf-Access-Authenticated-User-Email header bypassed the PIN")
		}
	}

	mgr := newManager(t, cf)
	r := httptest.NewRequest(http.MethodGet, "/api/apps", nil)
	r.Header.Set("Cf-Access-Jwt-Assertion", good.token(t, claims(nil)))
	st := mgr.Status(r)
	if !st.Authenticated || st.SSOEmail != "me@example.com" || st.SSOTeam != team {
		t.Fatalf("signed Access token should unlock: %+v", st)
	}

	r = httptest.NewRequest(http.MethodGet, "/", nil)
	r.AddCookie(&http.Cookie{Name: "CF_Authorization", Value: good.token(t, claims(nil))})
	if !mgr.Status(r).Authenticated {
		t.Fatal("CF_Authorization cookie should unlock")
	}
}
