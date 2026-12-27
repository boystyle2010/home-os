package auth

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"database/sql"
	"encoding/hex"
	"fmt"
	"log"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

const (
	legacyPinHashKey = "auth_pin_hash" // the single PIN of Home OS ≤ 0.14 (pre-accounts)
	sessionSecretKey = "auth_session_secret"
	sessionCookie    = "homeos_session"
	unlockCookie     = "homeos_unlock"
	cfSkipCookie     = "homeos_cf_skip"    // set by sign-out: no Cloudflare Access auto sign-in on this browser
	rememberTTL      = 30 * 24 * time.Hour // "keep me signed in for 30 days"
	sessionTTL       = 24 * time.Hour      // without "remember": a browser-session cookie, at most a day
	unlockTTL        = 12 * time.Hour      // after the PIN: until the browser closes, at most 12 h
	maxPinFailures   = 5                   // then the password is needed again
	reauthWindow     = 10 * time.Minute    // an account without a password must have signed in this recently to change its security
)

// Status is what /api/auth/status returns (and what Protect decides on).
type Status struct {
	// Setup: no account exists yet; the first one created is the administrator.
	Setup bool `json:"setup"`
	// SetupNeedsPin: an older Home OS had a PIN; it must be entered to create the first account.
	SetupNeedsPin bool `json:"setupNeedsPin,omitempty"`
	// SignedIn: a valid password (or SSO) session exists on this device.
	SignedIn bool `json:"signedIn"`
	// Locked: signed in, but the account uses a PIN and this browser has not entered it.
	Locked bool `json:"locked"`
	// Authenticated: the API is open to this request (signed in and unlocked).
	Authenticated bool  `json:"authenticated"`
	User          *User `json:"user,omitempty"`
	// PinEnabled mirrors User.PinEnabled for older UI code.
	PinEnabled bool `json:"pinEnabled"`
	// SSOEmail: the signed Cloudflare Access identity of this request, if any. It
	// signs in the account with the same email; on its own it opens nothing.
	SSOEmail string `json:"ssoEmail,omitempty"`
	// SSOTeam is the Cloudflare Access team domain Home OS trusts ("" = off).
	SSOTeam string `json:"ssoTeam,omitempty"`
}

type Manager struct {
	conn   *sql.DB
	secret []byte
	cf     *CFAccess // nil when Cloudflare Access sign-in is not configured
	st     *store
	seal   *sealer
	lim    *limiter
	oidc   *oidcManager
	// secretsRewritten: the session secret was stored as plaintext and is now sealed.
	secretsRewritten bool
	onDelete         []func(userID int64)
	onClosed         func()
}

// NewManager creates the auth manager. cf may be nil to disable Cloudflare Access.
// dataDir holds auth.key, the key that encrypts TOTP and SSO secrets.
func NewManager(conn *sql.DB, cf *CFAccess, dataDir string) (*Manager, error) {
	seal, err := newSealer(dataDir)
	if err != nil {
		return nil, err
	}
	hexSecret, rewritten, err := loadSessionSecret(conn, seal)
	if err != nil {
		return nil, err
	}
	secretBytes, err := hex.DecodeString(hexSecret)
	if err != nil {
		return nil, err
	}
	st := &store{db: conn}
	if err := st.init(); err != nil {
		return nil, fmt.Errorf("accounts schema: %w", err)
	}
	m := &Manager{conn: conn, secret: secretBytes, cf: cf, st: st, seal: seal, lim: newLimiter(), secretsRewritten: rewritten}
	m.oidc = newOIDCManager(m)
	if id := m.FirstAdminID(); id > 0 {
		_ = db.ClaimSharedRows(conn, id)
	}
	return m, nil
}

// loadSessionSecret returns the hex session key. A copy that was stored in the
// clear is sealed with auth.key before it is returned.
func loadSessionSecret(conn *sql.DB, seal *sealer) (string, bool, error) {
	raw, err := db.GetKV(conn, sessionSecretKey)
	if err != nil {
		return "", false, err
	}
	if strings.HasPrefix(raw, sealPrefix) {
		plain, err := seal.open(raw)
		if err != nil {
			return "", false, err
		}
		return plain, false, nil
	}
	if raw == "" {
		buf := make([]byte, 32)
		if _, err := rand.Read(buf); err != nil {
			return "", false, err
		}
		raw = hex.EncodeToString(buf)
		sealed, err := seal.seal(raw)
		if err != nil {
			return "", false, err
		}
		if err := db.SetKV(conn, sessionSecretKey, sealed); err != nil {
			return "", false, err
		}
		return raw, false, nil
	}
	if _, err := hex.DecodeString(raw); err != nil {
		return "", false, fmt.Errorf("auth session secret: %w", err)
	}
	sealed, err := seal.seal(raw)
	if err != nil {
		return "", false, err
	}
	if err := db.SetKV(conn, sessionSecretKey, sealed); err != nil {
		return "", false, err
	}
	return raw, true, nil
}

// ssoIdentity returns the identity from a valid, signed Cloudflare Access token.
// Unsigned headers such as Cf-Access-Authenticated-User-Email are ignored.
func (m *Manager) ssoIdentity(r *http.Request) string {
	if m.cf == nil {
		return ""
	}
	tok := TokenFromRequest(r)
	if tok == "" {
		return ""
	}
	id, err := m.cf.Verify(tok)
	if err != nil {
		return ""
	}
	return id
}

func (m *Manager) legacyPinHash() string {
	h, _ := db.GetKV(m.conn, legacyPinHashKey)
	return h
}

// checkLegacyPIN verifies the pre-accounts PIN (salt:sha256 format).
func (m *Manager) checkLegacyPIN(pin string) bool {
	parts := strings.SplitN(m.legacyPinHash(), ":", 2)
	if len(parts) != 2 {
		return false
	}
	sum := sha256.Sum256([]byte(parts[0] + ":" + pin))
	return subtle.ConstantTimeCompare([]byte(hex.EncodeToString(sum[:])), []byte(parts[1])) == 1
}

// current resolves the session and user of a request (nil when signed out).
func (m *Manager) current(r *http.Request) (*session, *User) {
	c, err := r.Cookie(sessionCookie)
	if err != nil {
		return nil, nil
	}
	sess, err := m.st.sessionByToken(c.Value)
	if err != nil {
		return nil, nil
	}
	u, err := m.st.userByID(sess.UserID)
	if err != nil || u.Disabled {
		return nil, nil
	}
	return sess, u
}

func (m *Manager) Status(r *http.Request) Status {
	st := Status{}
	if m.cf != nil {
		st.SSOTeam = m.cf.TeamDomain()
	}
	n, _ := m.st.countUsers()
	st.Setup = n == 0
	if st.Setup {
		st.SetupNeedsPin = m.legacyPinHash() != ""
	}
	st.SSOEmail = m.ssoIdentity(r)
	sess, u := m.current(r)
	if u != nil {
		st.User = u
		st.PinEnabled = u.PinEnabled
		st.Locked = u.PinEnabled && !m.unlocked(r, sess)
	}
	st.SignedIn = u != nil
	st.Authenticated = u != nil && !st.Locked
	return st
}

// ---- request context ----

type ctxKey struct{}

type identity struct {
	user *User    // nil for a Cloudflare Access identity without an account
	sess *session // nil for Cloudflare Access
}

func identityFrom(r *http.Request) identity {
	id, _ := r.Context().Value(ctxKey{}).(identity)
	return id
}

// Protect lets a request through when it is signed in and unlocked.
func (m *Manager) Protect(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		sess, u := m.current(r)
		if u == nil || (u.PinEnabled && !m.unlocked(r, sess)) {
			writeJSON(w, http.StatusUnauthorized, map[string]string{"error": "authentication required"})
			return
		}
		m.st.touchSession(sess.ID)
		next(w, r.WithContext(context.WithValue(r.Context(), ctxKey{}, identity{user: u, sess: sess})))
	}
}

// UserID is the signed-in account, or 0. Only meaningful inside Protect / Admin.
func UserID(r *http.Request) int64 {
	if u := identityFrom(r).user; u != nil {
		return u.ID
	}
	return 0
}

// IsAdmin reports whether the signed-in account is an administrator.
func IsAdmin(r *http.Request) bool {
	u := identityFrom(r).user
	return u != nil && u.Role == RoleAdmin
}

// FirstAdminID is the oldest enabled administrator, or 0 when there is none.
func (m *Manager) FirstAdminID() int64 {
	var id int64
	_ = m.conn.QueryRow(`SELECT id FROM users WHERE role = ? AND disabled = 0 ORDER BY id LIMIT 1`, RoleAdmin).Scan(&id)
	return id
}

// SessionID identifies the session of a request inside Protect / Admin. It is
// the stored hash, so it cannot be used as a cookie.
func SessionID(r *http.Request) string {
	if s := identityFrom(r).sess; s != nil {
		return s.ID
	}
	return ""
}

// AdminSession reports whether this session is still signed in, to an enabled
// administrator, and not locked by its PIN. Signing out, a password change, a
// demotion or a deletion ends it; the PIN opens a locked one again.
func (m *Manager) AdminSession(userID int64, sessID string) bool {
	var n int
	now := time.Now().Unix()
	err := m.conn.QueryRow(`SELECT COUNT(*) FROM sessions s JOIN users u ON u.id = s.user_id
		WHERE s.id = ? AND u.id = ? AND s.expires_at > ? AND u.disabled = 0 AND u.role = ?
		AND (u.pin_hash = '' OR s.unlocked_until > ?)`,
		sessID, userID, now, RoleAdmin, now).Scan(&n)
	return err == nil && n > 0
}

// OnSessionClosed sets what runs right after a session was locked or signed out.
func (m *Manager) OnSessionClosed(fn func()) { m.onClosed = fn }

func (m *Manager) sessionClosed() {
	if m.onClosed != nil {
		m.onClosed()
	}
}

// OnUserDeleted adds a cleanup for data kept outside the account tables.
func (m *Manager) OnUserDeleted(fn func(userID int64)) { m.onDelete = append(m.onDelete, fn) }

// UserActive reports whether the account exists and is not disabled.
func (m *Manager) UserActive(id int64) bool {
	if id <= 0 {
		return false
	}
	u, err := m.st.userByID(id)
	return err == nil && u != nil && !u.Disabled
}

// SecretsRewritten reports whether a plaintext session secret was sealed on startup.
func (m *Manager) SecretsRewritten() bool             { return m.secretsRewritten }
func (m *Manager) Seal(plain string) (string, error)  { return m.seal.seal(plain) }
func (m *Manager) Open(sealed string) (string, error) { return m.seal.open(sealed) }

// UserIDs returns the ID of every account, disabled ones included.
func (m *Manager) UserIDs() (map[int64]bool, error) {
	rows, err := m.conn.Query(`SELECT id FROM users`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := map[int64]bool{}
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids[id] = true
	}
	return ids, rows.Err()
}

// Admin is Protect for administrator-only endpoints.
func (m *Manager) Admin(next http.HandlerFunc) http.HandlerFunc {
	return m.Protect(func(w http.ResponseWriter, r *http.Request) {
		if u := identityFrom(r).user; u == nil || u.Role != RoleAdmin {
			writeJSON(w, http.StatusForbidden, map[string]string{"error": "administrator only"})
			return
		}
		next(w, r)
	})
}

// ---- cookies ----

func isHTTPS(r *http.Request) bool {
	return r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https")
}

func (m *Manager) setCookie(w http.ResponseWriter, r *http.Request, name, value string, maxAge int) {
	http.SetCookie(w, &http.Cookie{
		Name: name, Value: value, Path: "/", HttpOnly: true, Secure: isHTTPS(r),
		SameSite: http.SameSiteLaxMode, MaxAge: maxAge,
	})
}

func (m *Manager) clearCookies(w http.ResponseWriter, r *http.Request) {
	m.setCookie(w, r, sessionCookie, "", -1)
	m.setCookie(w, r, unlockCookie, "", -1)
}

// startSession signs the user in on this browser. The PIN is not asked right
// after a password or SSO sign-in. A Cloudflare Access sign-in (fromCF) only
// stands in for the password: an account with a PIN still has to enter it.
// authAt is when the password or the SSO provider proved who this is.
func (m *Manager) startSession(w http.ResponseWriter, r *http.Request, u *User, remember, fromCF bool, authAt time.Time) error {
	proved := int64(0)
	if !fromCF {
		proved = authAt.Unix()
	}
	ttl, maxAge := sessionTTL, 0 // 0 = browser-session cookie
	if remember {
		ttl, maxAge = rememberTTL, int(rememberTTL.Seconds())
	}
	tok, sess, err := m.st.createSession(u.ID, remember, ttl, r.UserAgent(), strings.TrimPrefix(clientIP(r), "ip:"), proved)
	if err != nil {
		return err
	}
	_ = m.st.set(u.ID, "last_login", time.Now().Unix())
	m.setCookie(w, r, sessionCookie, tok, maxAge)
	if !fromCF || !u.PinEnabled {
		m.setUnlock(w, r, sess.ID)
	} else {
		m.setCookie(w, r, unlockCookie, "", -1)
	}
	if !fromCF && u.cfBlocked {
		_ = m.st.set(u.ID, "cf_blocked", 0)
	}
	if _, err := r.Cookie(cfSkipCookie); err == nil {
		m.setCookie(w, r, cfSkipCookie, "", -1)
	}
	return nil
}

// cfSignIn signs a browser without a session in as the account whose email (or
// username) is its signed Cloudflare Access identity, unless the browser signed
// out of Home OS. It returns that account, or nil.
func (m *Manager) cfSignIn(w http.ResponseWriter, r *http.Request) *User {
	if m.cf == nil {
		return nil
	}
	if _, err := r.Cookie(cfSkipCookie); err == nil {
		return nil
	}
	email := m.ssoIdentity(r)
	if email == "" {
		return nil
	}
	u, err := m.st.userByEmailOrName(email)
	if err != nil || u.Disabled || u.cfBlocked {
		return nil
	}
	if m.startSession(w, r, u, false, true, time.Time{}) != nil {
		return nil
	}
	m.logEvent(r, u, "", evLogin, true, "cloudflare")
	return u
}

func (m *Manager) unlockSig(sessID string, exp int64) string {
	mac := hmac.New(sha256.New, m.secret)
	fmt.Fprintf(mac, "unlock|%s|%d", sessID, exp)
	return hex.EncodeToString(mac.Sum(nil))
}

func (m *Manager) setUnlock(w http.ResponseWriter, r *http.Request, sessID string) {
	exp := time.Now().Add(unlockTTL).Unix()
	if err := m.st.setUnlockedUntil(sessID, exp); err != nil {
		log.Printf("auth: unlock: %v", err) // stays locked: the PIN is asked again
	}
	m.setCookie(w, r, unlockCookie, strconv.FormatInt(exp, 10)+"."+m.unlockSig(sessID, exp), 0)
}

// unlocked needs both: the cookie of this browser, and a session that was not locked since.
func (m *Manager) unlocked(r *http.Request, sess *session) bool {
	if time.Now().Unix() >= sess.Unlocked {
		return false
	}
	c, err := r.Cookie(unlockCookie)
	if err != nil {
		return false
	}
	expStr, sig, ok := strings.Cut(c.Value, ".")
	if !ok {
		return false
	}
	exp, err := strconv.ParseInt(expStr, 10, 64)
	if err != nil || time.Now().Unix() >= exp {
		return false
	}
	return subtle.ConstantTimeCompare([]byte(sig), []byte(m.unlockSig(sess.ID, exp))) == 1
}
