package auth

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

func writeJSON(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(code)
	_ = json.NewEncoder(w).Encode(v)
}

func readJSON(r *http.Request, v any) error {
	return json.NewDecoder(io.LimitReader(r.Body, 64<<10)).Decode(v)
}

// fail answers with a machine-readable error code the UI translates.
func fail(w http.ResponseWriter, code int, errCode string) {
	writeJSON(w, code, map[string]string{"error": errCode})
}

func tooMany(w http.ResponseWriter, wait time.Duration) {
	secs := int(math.Ceil(wait.Seconds()))
	w.Header().Set("Retry-After", strconv.Itoa(secs))
	writeJSON(w, http.StatusTooManyRequests, map[string]any{"error": "too_many_attempts", "retryAfter": secs})
}

// statusPayload is /api/auth/status: auth state, the public SSO button and the
// lock screen look, so a device that never signed in draws the right screen.
func (m *Manager) statusPayload(st Status) any {
	return struct {
		Status
		OIDC oidcPublic  `json:"oidc"`
		Look db.LockLook `json:"look"`
	}{st, m.oidc.public(), db.GetLockLook(m.conn)}
}

// Register mounts the sign-in, account and user-management API.
func (m *Manager) Register(mux *http.ServeMux) {
	mux.HandleFunc("GET /api/auth/status", func(w http.ResponseWriter, r *http.Request) {
		st := m.Status(r)
		if !st.SignedIn && !st.Setup {
			if u := m.cfSignIn(w, r); u != nil {
				// Cloudflare replaces the password, not the PIN.
				st.SignedIn, st.Authenticated, st.Locked, st.User, st.PinEnabled = true, !u.PinEnabled, u.PinEnabled, u, u.PinEnabled
			}
		}
		writeJSON(w, http.StatusOK, m.statusPayload(st))
	})
	mux.HandleFunc("POST /api/auth/setup", m.handleSetup)
	mux.HandleFunc("POST /api/auth/login", m.handleLogin)
	mux.HandleFunc("POST /api/auth/pin", m.handlePin)
	mux.HandleFunc("POST /api/auth/logout", func(w http.ResponseWriter, r *http.Request) {
		if sess, u := m.current(r); sess != nil {
			_ = m.st.deleteSession(sess.ID)
			m.sessionClosed()
			m.logEvent(r, u, "", evLogout, true, "")
		}
		m.clearCookies(w, r)
		if m.cf != nil { // stay signed out even though Cloudflare Access still vouches for this browser
			m.setCookie(w, r, cfSkipCookie, "1", 0)
		}
		st := m.Status(r)
		st.SignedIn, st.Authenticated, st.Locked, st.User, st.PinEnabled = false, false, false, nil, false
		writeJSON(w, http.StatusOK, m.statusPayload(st))
	})
	// Lock: forget the PIN unlock of this session (the password session stays). What
	// was opened with it, the Home Assistant relay, closes too.
	mux.HandleFunc("POST /api/auth/lock", func(w http.ResponseWriter, r *http.Request) {
		if sess, u := m.current(r); u != nil {
			if err := m.st.setUnlockedUntil(sess.ID, 0); err != nil {
				fail(w, http.StatusInternalServerError, "server_error")
				return
			}
			m.sessionClosed()
		}
		m.setCookie(w, r, unlockCookie, "", -1)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	})

	// Your own account
	mux.HandleFunc("GET /api/account", m.Protect(m.handleAccount))
	mux.HandleFunc("PUT /api/account/password", m.Protect(m.handleChangePassword))
	mux.HandleFunc("PUT /api/account/pin", m.Protect(m.handleSetPin))
	mux.HandleFunc("POST /api/account/totp/setup", m.Protect(m.handleTOTPSetup))
	mux.HandleFunc("POST /api/account/totp/enable", m.Protect(m.handleTOTPEnable))
	mux.HandleFunc("POST /api/account/totp/disable", m.Protect(m.handleTOTPDisable))
	mux.HandleFunc("POST /api/account/totp/backup-codes", m.Protect(m.handleBackupCodes))
	mux.HandleFunc("POST /api/account/signout-others", m.Protect(func(w http.ResponseWriter, r *http.Request) {
		id := identityFrom(r)
		if id.user == nil {
			fail(w, http.StatusBadRequest, "no_account")
			return
		}
		_ = m.st.deleteUserSessions(id.user.ID, id.sess.ID)
		m.logEvent(r, id.user, "", evSignoutOther, true, "")
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	}))
	mux.HandleFunc("PUT /api/account/pin-auto", m.Protect(m.handlePinAuto))
	mux.HandleFunc("GET /api/account/activity", m.Protect(m.handleActivity))

	// Administrators: accounts
	mux.HandleFunc("GET /api/users", m.Admin(m.handleListUsers))
	mux.HandleFunc("POST /api/users", m.Admin(m.handleCreateUser))
	mux.HandleFunc("PUT /api/users/{id}", m.Admin(m.handleUpdateUser))
	mux.HandleFunc("DELETE /api/users/{id}", m.Admin(m.handleDeleteUser))

	m.oidc.register(mux)
}

// ---- first account ----

func (m *Manager) handleSetup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Confirm  string `json:"confirm"`
		Pin      string `json:"pin"` // the old Home OS PIN, when one was set
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	// One setup at a time, for every address. Counting users before the lock
	// let two requests both see an empty database and both become admin.
	ip := clientIP(r)
	wait, release := m.lim.Hold("setup", ip)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return
	}
	if n, _ := m.st.countUsers(); n > 0 {
		fail(w, http.StatusConflict, "already_set_up")
		return
	}
	legacy := m.legacyPinHash() != ""
	if legacy && !m.checkLegacyPIN(body.Pin) {
		m.lim.fail(ip)
		fail(w, http.StatusUnauthorized, "wrong_old_pin")
		return
	}
	name := strings.TrimSpace(body.Username)
	switch {
	case !validUsername(name):
		fail(w, http.StatusBadRequest, "invalid_username")
		return
	case !validPassword(body.Password):
		fail(w, http.StatusBadRequest, "weak_password")
		return
	case body.Password != body.Confirm:
		fail(w, http.StatusBadRequest, "password_mismatch")
		return
	}
	hash, err := hashSecret(body.Password)
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	// Created through Cloudflare Access: remember its email, so Access signs this account in later.
	u, err := m.st.createUser(name, hash, RoleAdmin, "", m.ssoIdentity(r))
	if err != nil {
		if n, _ := m.st.countUsers(); n > 0 {
			fail(w, http.StatusConflict, "already_set_up")
			return
		}
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	_ = db.ClaimSharedRows(m.conn, u.ID)
	// The old PIN becomes the administrator's quick-unlock PIN, now hashed with PBKDF2.
	if legacy {
		if h, err := hashSecret(body.Pin); err == nil {
			_ = m.st.set(u.ID, "pin_hash", h)
		}
		_ = db.SetKV(m.conn, legacyPinHashKey, "")
	}
	m.lim.reset(ip)
	if err := m.startSession(w, r, u, true, false, time.Now()); err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	m.logEvent(r, u, "", evLogin, true, "setup")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---- sign in ----

func (m *Manager) handleLogin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Remember bool   `json:"remember"`
		OTP      string `json:"otp"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	if n, _ := m.st.countUsers(); n == 0 {
		fail(w, http.StatusConflict, "no_account_yet")
		return
	}
	ip, uk := clientIP(r), userKey(body.Username)
	wait, release := m.lim.Hold(ip, uk)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return
	}
	u, err := m.st.userByName(body.Username)
	stored := ""
	if err == nil {
		stored = u.passwordHash
	}
	// Always one hash (dummy for unknown users or SSO-only accounts): same timing.
	if !checkSecret(stored, body.Password) || u == nil {
		m.lim.fail(ip, uk)
		m.logEvent(r, u, body.Username, evLoginFail, false, "password")
		fail(w, http.StatusUnauthorized, "invalid_credentials")
		return
	}
	if u.Disabled {
		m.logEvent(r, u, "", evLoginFail, false, "disabled")
		fail(w, http.StatusForbidden, "account_disabled")
		return
	}
	if u.TOTPEnabled {
		if strings.TrimSpace(body.OTP) == "" {
			writeJSON(w, http.StatusOK, map[string]bool{"otpRequired": true})
			return
		}
		if !m.checkSecondFactor(u, body.OTP) {
			m.lim.fail(ip, uk)
			m.logEvent(r, u, "", evLoginFail, false, "otp")
			fail(w, http.StatusUnauthorized, "invalid_otp")
			return
		}
	}
	m.lim.reset(ip, uk)
	if err := m.startSession(w, r, u, body.Remember, false, time.Now()); err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	m.logEvent(r, u, "", evLogin, true, "password")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// checkSecondFactor accepts a TOTP code (not reused) or a one-time backup code.
func (m *Manager) checkSecondFactor(u *User, code string) bool {
	secret, err := m.seal.open(u.totpSecret)
	if err == nil && secret != "" {
		if counter, ok := verifyTOTP(secret, code, u.totpLast, time.Now()); ok {
			_ = m.st.set(u.ID, "totp_last", counter)
			return true
		}
	}
	if rest, ok := useBackupCode(u.backupCodes, code); ok {
		_ = m.st.set(u.ID, "backup_codes", rest)
		return true
	}
	return false
}

// ---- PIN unlock ----

func (m *Manager) handlePin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Pin string `json:"pin"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	sess, u := m.current(r)
	if u == nil {
		fail(w, http.StatusUnauthorized, "signed_out")
		return
	}
	if !u.PinEnabled {
		m.setUnlock(w, r, sess.ID)
		writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
		return
	}
	key := "pin:" + sess.ID
	wait, release := m.lim.Hold(key)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return
	}
	if !checkSecret(u.pinHash, body.Pin) {
		n, err := m.st.pinFailures(sess.ID)
		if errors.Is(err, sql.ErrNoRows) {
			// This attempt was queued behind the one that deleted the session.
			m.clearCookies(w, r)
			fail(w, http.StatusUnauthorized, "pin_locked_out")
			return
		}
		if err != nil {
			fail(w, http.StatusInternalServerError, "server_error")
			return
		}
		n++
		if n >= maxPinFailures {
			// Too many wrong PINs: this device must sign in with the password again.
			_ = m.st.deleteSession(sess.ID)
			m.sessionClosed()
			m.clearCookies(w, r)
			_ = m.st.set(u.ID, "cf_blocked", 1) // and Cloudflare Access must not sign it straight back in
			m.logEvent(r, u, "", evPinLockout, false, "")
			fail(w, http.StatusUnauthorized, "pin_locked_out")
			return
		}
		_ = m.st.setPinFailures(sess.ID, n)
		m.logEvent(r, u, "", evPinUnlock, false, "")
		writeJSON(w, http.StatusUnauthorized, map[string]any{"error": "wrong_pin", "attemptsLeft": maxPinFailures - n})
		return
	}
	_ = m.st.setPinFailures(sess.ID, 0)
	m.lim.reset(key)
	m.setUnlock(w, r, sess.ID)
	if u.pinLen != len(body.Pin) { // PINs set before 0.18 did not keep their length
		_ = m.st.set(u.ID, "pin_len", len(body.Pin))
	}
	m.logEvent(r, u, "", evPinUnlock, true, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// ---- your account ----

// me returns the signed-in account, or answers 400 for a Cloudflare Access
// identity without one.
func (m *Manager) me(w http.ResponseWriter, r *http.Request) (*User, *session) {
	id := identityFrom(r)
	if id.user == nil {
		fail(w, http.StatusBadRequest, "no_account")
		return nil, nil
	}
	u, err := m.st.userByID(id.user.ID) // fresh copy
	if err != nil {
		fail(w, http.StatusNotFound, "not_found")
		return nil, nil
	}
	return u, id.sess
}

// confirmPassword checks the current password before a security change. An account
// made by SSO has none: it must have signed in at the provider a moment ago, so an
// old "keep me signed in" session cannot set a password, a PIN or 2FA.
func (m *Manager) confirmPassword(w http.ResponseWriter, r *http.Request, u *User, sess *session, password string) bool {
	if !u.HasPassword {
		if time.Since(time.Unix(sess.AuthAt, 0)) <= reauthWindow {
			return true
		}
		fail(w, http.StatusForbidden, "reauth_required")
		return false
	}
	key := "confirm:" + strconv.FormatInt(u.ID, 10)
	wait, release := m.lim.Hold(key)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return false
	}
	if !checkSecret(u.passwordHash, password) {
		m.lim.fail(key)
		fail(w, http.StatusUnauthorized, "wrong_password")
		return false
	}
	m.lim.reset(key)
	return true
}

func (m *Manager) handleAccount(w http.ResponseWriter, r *http.Request) {
	u, _ := m.me(w, r)
	if u == nil {
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": u, "backupCodesLeft": backupCount(u.backupCodes)})
}

func (m *Manager) handleChangePassword(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Current string `json:"current"`
		New     string `json:"new"`
		Confirm string `json:"confirm"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	u, sess := m.me(w, r)
	if u == nil {
		return
	}
	if !validPassword(body.New) {
		fail(w, http.StatusBadRequest, "weak_password")
		return
	}
	if body.New != body.Confirm {
		fail(w, http.StatusBadRequest, "password_mismatch")
		return
	}
	if !m.confirmPassword(w, r, u, sess, body.Current) {
		return
	}
	hash, err := hashSecret(body.New)
	if err == nil {
		err = m.st.update(u.ID, true, sess.ID, change{"password_hash", hash}) // signs out your other devices
	}
	if err != nil {
		failAccount(w, err)
		return
	}
	m.logEvent(r, u, "", evPassword, true, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (m *Manager) handleSetPin(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
		Pin      string `json:"pin"` // "" turns the PIN off
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	u, sess := m.me(w, r)
	if u == nil {
		return
	}
	if body.Pin != "" && !validPIN(body.Pin) {
		fail(w, http.StatusBadRequest, "invalid_pin")
		return
	}
	if !m.confirmPassword(w, r, u, sess, body.Password) {
		return
	}
	hash := ""
	if body.Pin != "" {
		var err error
		if hash, err = hashSecret(body.Pin); err != nil {
			fail(w, http.StatusInternalServerError, "server_error")
			return
		}
	}
	if err := m.st.update(u.ID, false, "", change{"pin_hash", hash}, change{"pin_len", len(body.Pin)}); err != nil {
		failAccount(w, err)
		return
	}
	m.setUnlock(w, r, sess.ID) // you just proved who you are: stay unlocked here
	if hash != "" {
		m.logEvent(r, u, "", evPinSet, true, "")
	} else {
		m.logEvent(r, u, "", evPinOff, true, "")
	}
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true, "pinEnabled": hash != ""})
}

func (m *Manager) handleTOTPSetup(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	_ = readJSON(r, &body)
	u, sess := m.me(w, r)
	if u == nil || !m.confirmPassword(w, r, u, sess, body.Password) {
		return
	}
	secret, err := newTOTPSecret()
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	sealed, err := m.seal.seal(secret)
	if err != nil || m.st.set(u.ID, "totp_pending", sealed) != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]string{"secret": secret, "uri": totpURI(secret, u.Username)})
}

func (m *Manager) handleTOTPEnable(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Code string `json:"code"`
	}
	_ = readJSON(r, &body)
	u, _ := m.me(w, r)
	if u == nil {
		return
	}
	secret, err := m.seal.open(u.totpPending)
	if err != nil || secret == "" {
		fail(w, http.StatusBadRequest, "setup_first")
		return
	}
	key := "totp:" + strconv.FormatInt(u.ID, 10)
	wait, release := m.lim.Hold(key)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return
	}
	counter, ok := verifyTOTP(secret, body.Code, 0, time.Now())
	if !ok {
		m.lim.fail(key)
		fail(w, http.StatusUnauthorized, "invalid_otp")
		return
	}
	codes, stored, err := newBackupCodes()
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	if err := m.st.update(u.ID, false, "", change{"totp_secret", u.totpPending}, change{"totp_pending", ""}, change{"totp_enabled", 1},
		change{"totp_last", counter}, change{"backup_codes", stored}); err != nil {
		failAccount(w, err)
		return
	}
	m.lim.reset(key)
	m.logEvent(r, u, "", evTOTPOn, true, "")
	writeJSON(w, http.StatusOK, map[string]any{"ok": true, "backupCodes": codes})
}

var totpOff = []change{{"totp_secret", ""}, {"totp_pending", ""}, {"totp_enabled", 0}, {"totp_last", 0}, {"backup_codes", ""}}

func (m *Manager) handleTOTPDisable(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
		Code     string `json:"code"`
	}
	_ = readJSON(r, &body)
	u, sess := m.me(w, r)
	if u == nil || !m.confirmPassword(w, r, u, sess, body.Password) {
		return
	}
	if u.TOTPEnabled {
		// The password check released its own lock. Guessing the OTP (or a
		// backup code) to turn 2FA off has to be limited too.
		key := "totp:" + strconv.FormatInt(u.ID, 10)
		wait, release := m.lim.Hold(key)
		defer release()
		if wait > 0 {
			tooMany(w, wait)
			return
		}
		if !m.checkSecondFactor(u, body.Code) {
			m.lim.fail(key)
			fail(w, http.StatusUnauthorized, "invalid_otp")
			return
		}
		m.lim.reset(key)
	}
	if err := m.st.update(u.ID, false, "", totpOff...); err != nil {
		failAccount(w, err)
		return
	}
	m.logEvent(r, u, "", evTOTPOff, true, "")
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (m *Manager) handleBackupCodes(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Password string `json:"password"`
	}
	_ = readJSON(r, &body)
	u, sess := m.me(w, r)
	if u == nil || !m.confirmPassword(w, r, u, sess, body.Password) {
		return
	}
	if !u.TOTPEnabled {
		fail(w, http.StatusBadRequest, "totp_off")
		return
	}
	codes, stored, err := newBackupCodes()
	if err != nil || m.st.set(u.ID, "backup_codes", stored) != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	m.logEvent(r, u, "", evBackupCodes, true, "")
	writeJSON(w, http.StatusOK, map[string]any{"backupCodes": codes})
}

// ---- administrators: accounts ----

func (m *Manager) handleListUsers(w http.ResponseWriter, r *http.Request) {
	users, err := m.st.listUsers()
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	if users == nil {
		users = []*User{}
	}
	writeJSON(w, http.StatusOK, users)
}

func (m *Manager) handleCreateUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Username string `json:"username"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	name := strings.TrimSpace(body.Username)
	if !validUsername(name) {
		fail(w, http.StatusBadRequest, "invalid_username")
		return
	}
	if !validPassword(body.Password) {
		fail(w, http.StatusBadRequest, "weak_password")
		return
	}
	if body.Role != RoleAdmin {
		body.Role = RoleUser
	}
	hash, err := hashSecret(body.Password)
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	u, err := m.st.createUser(name, hash, body.Role, "", "")
	if errors.Is(err, errUsernameTaken) {
		fail(w, http.StatusConflict, "username_taken")
		return
	}
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	m.logEvent(r, identityFrom(r).user, "", evUserCreate, true, u.Username+" ("+u.Role+")")
	writeJSON(w, http.StatusOK, u)
}

func (m *Manager) targetUser(w http.ResponseWriter, r *http.Request) *User {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return nil
	}
	u, err := m.st.userByID(id)
	if err != nil {
		fail(w, http.StatusNotFound, "not_found")
		return nil
	}
	return u
}

// failAccount answers a refused or failed account change.
func failAccount(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, errLastAdmin):
		fail(w, http.StatusConflict, "last_admin")
	case errors.Is(err, errNotFound):
		fail(w, http.StatusNotFound, "not_found")
	default:
		fail(w, http.StatusInternalServerError, "server_error")
	}
}

func (m *Manager) handleUpdateUser(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Role      *string `json:"role"`
		Disabled  *bool   `json:"disabled"`
		Password  *string `json:"password"`  // set a new password (signs the user out everywhere)
		ResetTOTP bool    `json:"resetTotp"` // turn off 2FA for a user who lost the phone
		ResetPin  bool    `json:"resetPin"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	u := m.targetUser(w, r)
	if u == nil {
		return
	}
	self := identityFrom(r).user
	isSelf := self != nil && self.ID == u.ID
	// Check everything first, then write once: a refused request changes nothing.
	var set []change
	var done []string
	signOut, keep := false, ""
	if body.Role != nil && *body.Role != u.Role {
		if *body.Role != RoleAdmin && *body.Role != RoleUser {
			fail(w, http.StatusBadRequest, "invalid_role")
			return
		}
		set, done = append(set, change{"role", *body.Role}), append(done, "role="+*body.Role)
	}
	if body.Disabled != nil && *body.Disabled != u.Disabled {
		if *body.Disabled && isSelf {
			fail(w, http.StatusConflict, "last_admin")
			return
		}
		set = append(set, change{"disabled", *body.Disabled})
		if *body.Disabled {
			done, signOut = append(done, "disabled"), true
		} else {
			done = append(done, "enabled")
		}
	}
	if body.Password != nil {
		if !validPassword(*body.Password) {
			fail(w, http.StatusBadRequest, "weak_password")
			return
		}
		hash, err := hashSecret(*body.Password)
		if err != nil {
			fail(w, http.StatusInternalServerError, "server_error")
			return
		}
		set, done, signOut = append(set, change{"password_hash", hash}), append(done, "password"), true
		if isSelf {
			keep = identityFrom(r).sess.ID
		}
	}
	if body.ResetTOTP {
		set, done = append(set, totpOff...), append(done, "2fa reset")
	}
	if body.ResetPin {
		set, done = append(set, change{"pin_hash", ""}), append(done, "pin reset")
	}
	if len(set) > 0 {
		if err := m.st.update(u.ID, signOut, keep, set...); err != nil {
			failAccount(w, err)
			return
		}
		m.logEvent(r, self, "", evUserUpdate, true, u.Username+": "+strings.Join(done, ", "))
	}
	fresh, err := m.st.userByID(u.ID)
	if err != nil {
		failAccount(w, err)
		return
	}
	writeJSON(w, http.StatusOK, fresh)
}

func (m *Manager) handleDeleteUser(w http.ResponseWriter, r *http.Request) {
	u := m.targetUser(w, r)
	if u == nil {
		return
	}
	if self := identityFrom(r).user; self != nil && self.ID == u.ID {
		fail(w, http.StatusConflict, "cannot_delete_self")
		return
	}
	if err := m.st.deleteUser(u.ID); err != nil {
		failAccount(w, err)
		return
	}
	for _, fn := range m.onDelete {
		fn(u.ID)
	}
	m.logEvent(r, identityFrom(r).user, "", evUserDelete, true, u.Username)
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// handlePinAuto turns "unlock as soon as the PIN is complete" on or off for your account.
func (m *Manager) handlePinAuto(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Enabled bool `json:"enabled"`
	}
	if err := readJSON(r, &body); err != nil {
		fail(w, http.StatusBadRequest, "invalid_request")
		return
	}
	u, _ := m.me(w, r)
	if u == nil {
		return
	}
	if err := m.st.set(u.ID, "pin_auto", body.Enabled); err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	detail := "off"
	if body.Enabled {
		detail = "on"
	}
	m.logEvent(r, u, "", evPinAuto, true, detail)
	fresh, _ := m.st.userByID(u.ID)
	writeJSON(w, http.StatusOK, fresh)
}
