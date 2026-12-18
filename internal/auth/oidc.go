package auth

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

// Single sign-on with any OpenID Connect provider (Authentik, Keycloak,
// Authelia, Google, Microsoft, ...): authorization code flow with PKCE, a
// state bound to this browser by a cookie, and a nonce checked in the ID token.

const (
	oidcConfigKey = "auth_oidc_config"
	oidcCookie    = "homeos_oidc"
	oidcFlowTTL   = 10 * time.Minute
	callbackPath  = "/api/auth/oidc/callback"
)

// oidcConfig is stored in the settings table; the client secret is encrypted
// with auth.key.
type oidcConfig struct {
	Enabled      bool   `json:"enabled"`
	Provider     string `json:"provider"` // icon hint: authentik, keycloak, authelia, google, microsoft, generic
	Label        string `json:"label"`    // button text, e.g. "Authentik"
	Issuer       string `json:"issuer"`
	ClientID     string `json:"clientId"`
	ClientSecret string `json:"clientSecret,omitempty"` // sealed when stored; never sent to the browser
	RedirectURL  string `json:"redirectUrl"`            // "" = this server's address + callbackPath
	// AutoCreate makes an account for a new SSO user; off = only accounts
	// linked by email (LinkByEmail) or by an earlier SSO sign-in get in.
	AutoCreate  bool   `json:"autoCreate"`
	DefaultRole string `json:"defaultRole"`
	// LinkByEmail joins an SSO sign-in to an existing account whose email or
	// username is the provider's verified email.
	LinkByEmail bool `json:"linkByEmail"`
	// AllowedGroups, when set, admits only members of one of these groups
	// (the ID token's "groups" claim).
	AllowedGroups []string `json:"allowedGroups"`
}

type oidcPublic struct {
	Enabled  bool   `json:"enabled"`
	Label    string `json:"label,omitempty"`
	Provider string `json:"provider,omitempty"`
}

type oidcFlow struct {
	nonce, verifier string
	remember        bool
	created         time.Time
}

type oidcManager struct {
	m *Manager

	mu       sync.Mutex
	provider *oidc.Provider
	issuer   string // the issuer provider was made for
	flows    map[string]oidcFlow
}

func newOIDCManager(m *Manager) *oidcManager {
	return &oidcManager{m: m, flows: map[string]oidcFlow{}}
}

func (o *oidcManager) config() oidcConfig {
	var c oidcConfig
	raw, _ := db.GetKV(o.m.conn, oidcConfigKey)
	if raw != "" {
		_ = json.Unmarshal([]byte(raw), &c)
	}
	if c.DefaultRole != RoleAdmin {
		c.DefaultRole = RoleUser
	}
	return c
}

func (o *oidcManager) ready(c oidcConfig) bool {
	return c.Enabled && c.Issuer != "" && c.ClientID != ""
}

func (o *oidcManager) public() oidcPublic {
	c := o.config()
	if !o.ready(c) {
		return oidcPublic{}
	}
	label := c.Label
	if label == "" {
		label = "SSO"
	}
	return oidcPublic{Enabled: true, Label: label, Provider: c.Provider}
}

// providerFor discovers (and caches) the provider. The context lives as long as
// the provider: go-oidc fetches signing keys with it later.
func (o *oidcManager) providerFor(issuer string) (*oidc.Provider, error) {
	o.mu.Lock()
	defer o.mu.Unlock()
	if o.provider != nil && o.issuer == issuer {
		return o.provider, nil
	}
	ctx := oidc.ClientContext(context.Background(), &http.Client{Timeout: 15 * time.Second})
	p, err := oidc.NewProvider(ctx, issuer)
	if err != nil {
		return nil, err
	}
	o.provider, o.issuer = p, issuer
	return p, nil
}

func (o *oidcManager) oauthConfig(r *http.Request, c oidcConfig, p *oidc.Provider) (*oauth2.Config, error) {
	secret, err := o.m.seal.open(c.ClientSecret)
	if err != nil {
		return nil, err
	}
	redirect := c.RedirectURL
	if redirect == "" {
		scheme := "http"
		if isHTTPS(r) {
			scheme = "https"
		}
		redirect = scheme + "://" + r.Host + callbackPath
	}
	return &oauth2.Config{
		ClientID: c.ClientID, ClientSecret: secret, RedirectURL: redirect,
		Endpoint: p.Endpoint(), Scopes: []string{oidc.ScopeOpenID, "profile", "email"},
	}, nil
}

func randHex(n int) string {
	b := make([]byte, n)
	_, _ = rand.Read(b)
	return hex.EncodeToString(b)
}

// back sends the browser home with an error code the sign-in screen shows.
func back(w http.ResponseWriter, r *http.Request, errCode string) {
	target := "/"
	if errCode != "" {
		target = "/?sso_error=" + url.QueryEscape(errCode)
	}
	http.Redirect(w, r, target, http.StatusFound)
}

func (o *oidcManager) register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/oidc/login", o.handleLogin)
	mux.HandleFunc("GET "+callbackPath, o.handleCallback)
	mux.HandleFunc("GET /api/auth/oidc/config", o.m.Admin(o.handleGetConfig))
	mux.HandleFunc("PUT /api/auth/oidc/config", o.m.Admin(o.handlePutConfig))
}

func (o *oidcManager) handleLogin(w http.ResponseWriter, r *http.Request) {
	c := o.config()
	if !o.ready(c) {
		back(w, r, "sso_off")
		return
	}
	if n, _ := o.m.st.countUsers(); n == 0 {
		back(w, r, "no_account_yet") // the administrator is created with a password first
		return
	}
	p, err := o.providerFor(c.Issuer)
	if err != nil {
		back(w, r, "sso_unreachable")
		return
	}
	oc, err := o.oauthConfig(r, c, p)
	if err != nil {
		back(w, r, "sso_misconfigured")
		return
	}
	state, nonce, verifier := randHex(24), randHex(24), oauth2.GenerateVerifier()

	o.mu.Lock()
	now := time.Now()
	for k, f := range o.flows {
		if now.Sub(f.created) > oidcFlowTTL {
			delete(o.flows, k)
		}
	}
	if len(o.flows) > 1000 { // a flood of unfinished sign-ins: start over
		clear(o.flows)
	}
	o.flows[state] = oidcFlow{nonce: nonce, verifier: verifier, remember: r.URL.Query().Get("remember") == "1", created: now}
	o.mu.Unlock()

	o.m.setCookie(w, r, oidcCookie, state, int(oidcFlowTTL.Seconds()))
	http.Redirect(w, r, oc.AuthCodeURL(state, oidc.Nonce(nonce), oauth2.S256ChallengeOption(verifier)), http.StatusFound)
}

type oidcClaims struct {
	Subject           string `json:"sub"`
	Email             string `json:"email"`
	EmailVerified     *bool  `json:"email_verified"`
	PreferredUsername string `json:"preferred_username"`
	Name              string `json:"name"`
	Nonce             string `json:"nonce"`
	Groups            []any  `json:"groups"`
}

func (o *oidcManager) handleCallback(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	state := q.Get("state")
	c, err := r.Cookie(oidcCookie)
	o.m.setCookie(w, r, oidcCookie, "", -1)
	if err != nil || state == "" || c.Value != state {
		back(w, r, "sso_state")
		return
	}
	o.mu.Lock()
	flow, ok := o.flows[state]
	delete(o.flows, state)
	o.mu.Unlock()
	if !ok || time.Since(flow.created) > oidcFlowTTL {
		back(w, r, "sso_state")
		return
	}
	if q.Get("error") != "" {
		back(w, r, "sso_denied")
		return
	}
	cfg := o.config()
	if !o.ready(cfg) {
		back(w, r, "sso_off")
		return
	}
	p, err := o.providerFor(cfg.Issuer)
	if err != nil {
		back(w, r, "sso_unreachable")
		return
	}
	oc, err := o.oauthConfig(r, cfg, p)
	if err != nil {
		back(w, r, "sso_misconfigured")
		return
	}
	ctx, cancel := context.WithTimeout(oidc.ClientContext(r.Context(), &http.Client{Timeout: 15 * time.Second}), 20*time.Second)
	defer cancel()
	tok, err := oc.Exchange(ctx, q.Get("code"), oauth2.VerifierOption(flow.verifier))
	if err != nil {
		back(w, r, "sso_exchange")
		return
	}
	rawID, _ := tok.Extra("id_token").(string)
	if rawID == "" {
		back(w, r, "sso_exchange")
		return
	}
	idt, err := p.Verifier(&oidc.Config{ClientID: cfg.ClientID}).Verify(ctx, rawID)
	if err != nil {
		back(w, r, "sso_token")
		return
	}
	var cl oidcClaims
	if err := idt.Claims(&cl); err != nil || cl.Nonce != flow.nonce || cl.Subject == "" {
		back(w, r, "sso_token")
		return
	}
	if !inGroups(cl.Groups, cfg.AllowedGroups) {
		back(w, r, "sso_not_allowed")
		return
	}
	u, errCode := o.accountFor(cfg, idt.Issuer+"|"+cl.Subject, cl)
	if errCode != "" {
		back(w, r, errCode)
		return
	}
	if u.Disabled {
		back(w, r, "account_disabled")
		return
	}
	if err := o.m.startSession(w, r, u, flow.remember, false); err != nil {
		back(w, r, "server_error")
		return
	}
	o.m.logEvent(r, u, "", evLogin, true, "sso")
	back(w, r, "")
}

func inGroups(have []any, allowed []string) bool {
	if len(allowed) == 0 {
		return true
	}
	for _, g := range have {
		s, _ := g.(string)
		for _, a := range allowed {
			if s != "" && strings.EqualFold(s, strings.TrimSpace(a)) {
				return true
			}
		}
	}
	return false
}

// accountFor finds the account of an SSO identity: one linked before, an
// existing account with the same verified email (if allowed), or a new one.
func (o *oidcManager) accountFor(cfg oidcConfig, subject string, cl oidcClaims) (*User, string) {
	st := o.m.st
	if u, err := st.userByOIDC(subject); err == nil {
		return u, ""
	}
	verified := cl.EmailVerified == nil || *cl.EmailVerified // providers without the claim only send verified emails
	email := strings.TrimSpace(cl.Email)
	if cfg.LinkByEmail && email != "" && verified {
		if u, err := st.userByEmailOrName(email); err == nil && !u.SSO {
			_ = st.set(u.ID, "oidc_subject", subject)
			if u.Email == "" {
				_ = st.set(u.ID, "email", email)
			}
			return u, ""
		}
	}
	if !cfg.AutoCreate {
		return nil, "sso_no_account"
	}
	base := ssoUsername(cl.PreferredUsername, email, cl.Name)
	for i := 0; i < 50; i++ {
		name := base
		if i > 0 {
			suffix := strconv.Itoa(i + 1)
			name = trimTo(base, 32-len(suffix)) + suffix
		}
		u, err := st.createUser(name, "", cfg.DefaultRole, subject, email)
		if err == nil {
			return u, ""
		}
		if !errors.Is(err, errUsernameTaken) {
			return nil, "server_error"
		}
	}
	return nil, "server_error"
}

var nonUsername = regexp.MustCompile(`[^A-Za-z0-9._@-]+`)

// ssoUsername derives a valid username from the provider's claims.
func ssoUsername(preferred, email, name string) string {
	for _, c := range []string{preferred, strings.SplitN(email, "@", 2)[0], name} {
		s := strings.Trim(nonUsername.ReplaceAllString(strings.TrimSpace(c), "."), ".")
		s = trimTo(s, 32)
		if validUsername(s) {
			return s
		}
	}
	return "sso-user"
}

func trimTo(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

// ---- administrator settings ----

func (o *oidcManager) handleGetConfig(w http.ResponseWriter, r *http.Request) {
	c := o.config()
	hasSecret := c.ClientSecret != ""
	c.ClientSecret = ""
	if c.AllowedGroups == nil {
		c.AllowedGroups = []string{}
	}
	scheme := "http"
	if isHTTPS(r) {
		scheme = "https"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"config":          c,
		"hasSecret":       hasSecret,
		"defaultRedirect": scheme + "://" + r.Host + callbackPath,
	})
}

func (o *oidcManager) handlePutConfig(w http.ResponseWriter, r *http.Request) {
	var in struct {
		oidcConfig
		ClearSecret bool `json:"clearSecret"`
	}
	if err := readJSON(r, &in); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	c := in.oidcConfig
	c.Issuer = strings.TrimRight(strings.TrimSpace(c.Issuer), "/")
	c.ClientID = strings.TrimSpace(c.ClientID)
	c.RedirectURL = strings.TrimSpace(c.RedirectURL)
	c.Label = trimTo(strings.TrimSpace(c.Label), 40)
	if c.DefaultRole != RoleAdmin {
		c.DefaultRole = RoleUser
	}
	groups := []string{}
	for _, g := range c.AllowedGroups {
		if g = strings.TrimSpace(g); g != "" {
			groups = append(groups, g)
		}
	}
	c.AllowedGroups = groups
	for _, u := range []string{c.Issuer, c.RedirectURL} {
		if u == "" {
			continue
		}
		pu, err := url.Parse(u)
		if err != nil || (pu.Scheme != "https" && pu.Scheme != "http") || pu.Host == "" {
			fail(w, http.StatusBadRequest, "invalid_url")
			return
		}
	}
	if c.Enabled && (c.Issuer == "" || c.ClientID == "") {
		fail(w, http.StatusBadRequest, "sso_incomplete")
		return
	}
	// Secret: a new one replaces, empty keeps the stored one, clearSecret removes it.
	old := o.config()
	switch {
	case in.ClearSecret:
		c.ClientSecret = ""
	case c.ClientSecret != "":
		sealed, err := o.m.seal.seal(c.ClientSecret)
		if err != nil {
			fail(w, http.StatusInternalServerError, "server_error")
			return
		}
		c.ClientSecret = sealed
	default:
		c.ClientSecret = old.ClientSecret
	}
	// Check the issuer now, so a typo shows in Settings and not at sign-in.
	if c.Enabled {
		if _, err := o.providerFor(c.Issuer); err != nil {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "sso_unreachable", "detail": err.Error()})
			return
		}
	}
	raw, _ := json.Marshal(c)
	if err := db.SetKV(o.m.conn, oidcConfigKey, string(raw)); err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	o.handleGetConfig(w, r)
}
