package auth

import (
	"crypto"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"
)

// CFAccess verifies Cloudflare Access JWTs (header Cf-Access-Jwt-Assertion or the
// CF_Authorization cookie) against the team's published signing keys.
//
// Only a token signed by https://<team>.cloudflareaccess.com is trusted. The
// plain Cf-Access-Authenticated-User-Email header is never trusted on its own:
// anyone who can reach Home OS directly (e.g. on the LAN) could forge it.
type CFAccess struct {
	teamDomain string // e.g. boystyle2010.cloudflareaccess.com
	audience   string // optional Application Audience (AUD) tag
	certsURL   string
	client     *http.Client
	now        func() time.Time

	mu          sync.RWMutex
	keys        map[string]*rsa.PublicKey
	fetchedAt   time.Time
	lastAttempt time.Time
}

const (
	cfKeysMaxAge   = 6 * time.Hour
	cfRefetchDelay = 30 * time.Second
	cfClockSkew    = 60 * time.Second
)

var errCFInvalid = errors.New("invalid cloudflare access token")

// NewCFAccess returns nil when no team domain is configured, which disables
// Cloudflare Access sign-in entirely.
func NewCFAccess(teamDomain, audience string) *CFAccess {
	d := strings.TrimSpace(strings.ToLower(teamDomain))
	d = strings.TrimPrefix(strings.TrimPrefix(d, "https://"), "http://")
	d = strings.TrimSuffix(d, "/")
	if d == "" {
		return nil
	}
	return &CFAccess{
		teamDomain: d,
		audience:   strings.TrimSpace(audience),
		certsURL:   "https://" + d + "/cdn-cgi/access/certs",
		client:     &http.Client{Timeout: 5 * time.Second},
		now:        time.Now,
		keys:       map[string]*rsa.PublicKey{},
	}
}

func (c *CFAccess) TeamDomain() string { return c.teamDomain }
func (c *CFAccess) HasAudience() bool  { return c.audience != "" }

// TokenFromRequest returns the Access JWT Cloudflare attached to the request.
func TokenFromRequest(r *http.Request) string {
	if t := strings.TrimSpace(r.Header.Get("Cf-Access-Jwt-Assertion")); t != "" {
		return t
	}
	if ck, err := r.Cookie("CF_Authorization"); err == nil {
		return strings.TrimSpace(ck.Value)
	}
	return ""
}

type cfClaims struct {
	Iss        string          `json:"iss"`
	Aud        json.RawMessage `json:"aud"`
	Exp        int64           `json:"exp"`
	Nbf        int64           `json:"nbf"`
	Email      string          `json:"email"`
	CommonName string          `json:"common_name"` // service tokens
}

// Verify checks the token's signature, issuer, expiry and (when configured)
// audience, and returns the signed-in identity.
func (c *CFAccess) Verify(token string) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return "", errCFInvalid
	}
	var header struct {
		Alg string `json:"alg"`
		Kid string `json:"kid"`
	}
	if err := decodeSegment(parts[0], &header); err != nil || header.Alg != "RS256" || header.Kid == "" {
		return "", errCFInvalid
	}
	var claims cfClaims
	if err := decodeSegment(parts[1], &claims); err != nil {
		return "", errCFInvalid
	}
	sig, err := base64.RawURLEncoding.DecodeString(parts[2])
	if err != nil {
		return "", errCFInvalid
	}

	key, err := c.key(header.Kid)
	if err != nil {
		return "", err
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if err := rsa.VerifyPKCS1v15(key, crypto.SHA256, digest[:], sig); err != nil {
		return "", errCFInvalid
	}

	now := c.now()
	if claims.Iss != "https://"+c.teamDomain {
		return "", fmt.Errorf("%w: issuer", errCFInvalid)
	}
	if claims.Exp == 0 || now.After(time.Unix(claims.Exp, 0).Add(cfClockSkew)) {
		return "", fmt.Errorf("%w: expired", errCFInvalid)
	}
	if claims.Nbf != 0 && now.Add(cfClockSkew).Before(time.Unix(claims.Nbf, 0)) {
		return "", fmt.Errorf("%w: not yet valid", errCFInvalid)
	}
	if c.audience != "" && !audContains(claims.Aud, c.audience) {
		return "", fmt.Errorf("%w: audience", errCFInvalid)
	}
	id := claims.Email
	if id == "" {
		id = claims.CommonName
	}
	if id == "" {
		id = "Cloudflare Access"
	}
	return id, nil
}

func (c *CFAccess) key(kid string) (*rsa.PublicKey, error) {
	c.mu.RLock()
	k, ok := c.keys[kid]
	fresh := c.now().Sub(c.fetchedAt) < cfKeysMaxAge
	c.mu.RUnlock()
	if ok && fresh {
		return k, nil
	}
	if err := c.refresh(); err != nil && !ok {
		return nil, err
	}
	c.mu.RLock()
	defer c.mu.RUnlock()
	if k, ok := c.keys[kid]; ok {
		return k, nil
	}
	return nil, fmt.Errorf("%w: unknown signing key", errCFInvalid)
}

// refresh downloads the team's signing keys, at most once per cfRefetchDelay so
// tokens with random key IDs can't be used to hammer Cloudflare.
func (c *CFAccess) refresh() error {
	c.mu.Lock()
	if c.now().Sub(c.lastAttempt) < cfRefetchDelay {
		c.mu.Unlock()
		return errors.New("cloudflare access keys: refresh throttled")
	}
	c.lastAttempt = c.now()
	c.mu.Unlock()

	resp, err := c.client.Get(c.certsURL)
	if err != nil {
		return fmt.Errorf("cloudflare access keys: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return fmt.Errorf("cloudflare access keys: status %d", resp.StatusCode)
	}
	var jwks struct {
		Keys []struct {
			Kid string `json:"kid"`
			Kty string `json:"kty"`
			N   string `json:"n"`
			E   string `json:"e"`
		} `json:"keys"`
	}
	if err := json.NewDecoder(http.MaxBytesReader(nil, resp.Body, 1<<20)).Decode(&jwks); err != nil {
		return fmt.Errorf("cloudflare access keys: %w", err)
	}
	keys := map[string]*rsa.PublicKey{}
	for _, k := range jwks.Keys {
		if k.Kty != "RSA" || k.Kid == "" {
			continue
		}
		nb, err1 := base64.RawURLEncoding.DecodeString(k.N)
		eb, err2 := base64.RawURLEncoding.DecodeString(k.E)
		if err1 != nil || err2 != nil || len(eb) == 0 || len(eb) > 4 {
			continue
		}
		e := 0
		for _, b := range eb {
			e = e<<8 | int(b)
		}
		keys[k.Kid] = &rsa.PublicKey{N: new(big.Int).SetBytes(nb), E: e}
	}
	if len(keys) == 0 {
		return errors.New("cloudflare access keys: none found")
	}
	c.mu.Lock()
	c.keys = keys
	c.fetchedAt = c.now()
	c.mu.Unlock()
	return nil
}

func decodeSegment(seg string, v any) error {
	raw, err := base64.RawURLEncoding.DecodeString(seg)
	if err != nil {
		return err
	}
	return json.Unmarshal(raw, v)
}

func audContains(raw json.RawMessage, want string) bool {
	var one string
	if json.Unmarshal(raw, &one) == nil {
		return one == want
	}
	var many []string
	if json.Unmarshal(raw, &many) == nil {
		for _, a := range many {
			if a == want {
				return true
			}
		}
	}
	return false
}
