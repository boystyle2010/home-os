package auth

import (
	"database/sql"
	"encoding/base32"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/boystyle2010/home-os/internal/db"
)

// BackupAccount is an account inside an encrypted backup. Passwords, PINs and
// backup codes stay hashed. The 2FA secret is in the clear in here, because the
// machine that restores it has another auth.key: it seals it again.
type BackupAccount struct {
	ID           int64  `json:"id"`
	Username     string `json:"username"`
	Role         string `json:"role"`
	Disabled     bool   `json:"disabled,omitempty"`
	PasswordHash string `json:"passwordHash,omitempty"`
	PinHash      string `json:"pinHash,omitempty"`
	PinLen       int    `json:"pinLen,omitempty"`
	PinAuto      bool   `json:"pinAuto,omitempty"`
	TOTPSecret   string `json:"totpSecret,omitempty"` // only when 2FA is on
	TOTPLast     int64  `json:"totpLast,omitempty"`
	BackupCodes  string `json:"backupCodes,omitempty"`
	OIDCSubject  string `json:"oidcSubject,omitempty"`
	Email        string `json:"email,omitempty"`
	CFBlocked    bool   `json:"cfBlocked,omitempty"`
	CreatedAt    int64  `json:"createdAt,omitempty"`
	LastLogin    int64  `json:"lastLogin,omitempty"`
}

// BackupSSO is the SSO configuration with its client secret in the clear.
type BackupSSO struct{ oidcConfig }

// Issuer of the provider, for the preview.
func (b *BackupSSO) Issuer() string { return b.oidcConfig.Issuer }

// LocalAccount is an account of this machine.
type LocalAccount struct {
	ID       int64
	Username string
	Role     string
	Disabled bool
}

type querier interface {
	Query(query string, args ...any) (*sql.Rows, error)
}

func localAccounts(q querier) ([]LocalAccount, error) {
	rows, err := q.Query(`SELECT id, username, role, disabled FROM users ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []LocalAccount
	for rows.Next() {
		var a LocalAccount
		if err := rows.Scan(&a.ID, &a.Username, &a.Role, &a.Disabled); err != nil {
			return nil, err
		}
		out = append(out, a)
	}
	return out, rows.Err()
}

// Accounts lists the accounts of this machine, oldest first.
func (m *Manager) Accounts() ([]LocalAccount, error) { return localAccounts(m.conn) }

// MachineID tells one Home OS from another. It says nothing about the secret.
func (m *Manager) MachineID() string { return m.unlockSig("machine", 0)[:12] }

// Confirm asks the signed-in account for its password, or for a recent SSO
// sign-in. It answers the request itself when that fails.
func (m *Manager) Confirm(w http.ResponseWriter, r *http.Request, password string) bool {
	u, sess := m.me(w, r)
	return u != nil && m.confirmPassword(w, r, u, sess, password)
}

// TryPassword runs one attempt at a file password under the sign-in limits. try
// reports a wrong or a right password. false = the request was answered (too many attempts).
func (m *Manager) TryPassword(w http.ResponseWriter, r *http.Request, try func() (wrong, right bool)) bool {
	key := "backupfile:" + strconv.FormatInt(UserID(r), 10)
	wait, release := m.lim.Hold(key)
	defer release()
	if wait > 0 {
		tooMany(w, wait)
		return false
	}
	switch wrong, right := try(); {
	case wrong:
		m.lim.fail(key)
	case right:
		m.lim.reset(key)
	}
	return true
}

// LogBackup records an encrypted export or a restore.
func (m *Manager) LogBackup(r *http.Request, restore bool, detail string) {
	kind := evBackupExport
	if restore {
		kind = evBackupRestore
	}
	m.logEvent(r, identityFrom(r).user, "", kind, true, detail)
}

// ExportAccounts returns every account and the SSO configuration (nil = none).
func (m *Manager) ExportAccounts() ([]BackupAccount, *BackupSSO, error) {
	users, err := m.st.listUsers()
	if err != nil {
		return nil, nil, err
	}
	out := make([]BackupAccount, 0, len(users))
	for _, u := range users {
		a := BackupAccount{ID: u.ID, Username: u.Username, Role: u.Role, Disabled: u.Disabled, PasswordHash: u.passwordHash,
			PinHash: u.pinHash, PinLen: u.pinLen, PinAuto: u.PinAuto, OIDCSubject: u.oidcSubject, Email: u.Email,
			CFBlocked: u.cfBlocked, CreatedAt: u.CreatedAt, LastLogin: u.LastLogin}
		if u.TOTPEnabled {
			if a.TOTPSecret, err = m.seal.open(u.totpSecret); err != nil {
				return nil, nil, fmt.Errorf("2FA of %s: %w", u.Username, err)
			}
			a.TOTPLast, a.BackupCodes = u.totpLast, u.backupCodes
		}
		out = append(out, a)
	}
	raw, err := db.GetKV(m.conn, oidcConfigKey)
	if err != nil || raw == "" {
		return out, nil, err
	}
	c := m.oidc.config()
	if c.ClientSecret, err = m.seal.open(c.ClientSecret); err != nil {
		return nil, nil, fmt.Errorf("SSO client secret: %w", err)
	}
	return out, &BackupSSO{c}, nil
}

func validHash(h string) bool {
	parts := strings.Split(h, "$")
	if len(parts) != 4 || parts[0] != hashPrefix {
		return false
	}
	iter, err := strconv.Atoi(parts[1])
	salt, err1 := hex.DecodeString(parts[2])
	key, err2 := hex.DecodeString(parts[3])
	return err == nil && err1 == nil && err2 == nil && iter >= 1000 && iter <= 10_000_000 && len(salt) > 0 && len(key) > 0
}

// CheckAccounts refuses a list that could not be used here. Nothing is written.
func CheckAccounts(list []BackupAccount, sso *BackupSSO) error {
	if sso != nil {
		for _, raw := range []string{sso.oidcConfig.Issuer, sso.RedirectURL} {
			if u, err := url.Parse(raw); raw != "" && (err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "") {
				return errors.New("SSO: invalid address")
			}
		}
		if sso.Enabled && (sso.oidcConfig.Issuer == "" || sso.ClientID == "") {
			return errors.New("SSO: incomplete settings")
		}
	}
	names, ids, subjects := map[string]bool{}, map[int64]bool{}, map[string]bool{}
	admin := false
	for i, a := range list {
		name := strings.ToLower(a.Username)
		bad := func(what string) error { return fmt.Errorf("account %d (%.40q): %s", i+1, a.Username, what) }
		switch {
		case !validUsername(a.Username) || names[name]:
			return bad("invalid or repeated name")
		case a.ID <= 0 || ids[a.ID]:
			return bad("invalid or repeated id")
		case a.Role != RoleAdmin && a.Role != RoleUser:
			return bad("unknown role")
		case a.PasswordHash != "" && !validHash(a.PasswordHash):
			return bad("unknown password hash")
		case a.PinHash != "" && !validHash(a.PinHash):
			return bad("unknown PIN hash")
		case a.PinLen < 0 || a.PinLen > 6:
			return bad("invalid PIN length")
		case a.OIDCSubject != "" && subjects[a.OIDCSubject]:
			return bad("repeated SSO identity")
		}
		if a.TOTPSecret != "" {
			if key, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(a.TOTPSecret); err != nil || len(key) < 10 {
				return bad("invalid 2FA secret")
			}
			var codes []string
			if a.BackupCodes != "" && json.Unmarshal([]byte(a.BackupCodes), &codes) != nil {
				return bad("invalid backup codes")
			}
		}
		names[name], ids[a.ID], subjects[a.OIDCSubject] = true, true, true
		if a.Role == RoleAdmin && !a.Disabled && (a.PasswordHash != "" || (a.OIDCSubject != "" && sso != nil && sso.Enabled)) {
			admin = true
		}
	}
	if !admin {
		return errors.New("no administrator in this backup can sign in")
	}
	return nil
}

// AccountPlan is what restoring accounts does on this machine.
type AccountPlan struct {
	// IDs maps an id of the file to the id here. An account with the same name
	// keeps the id it has here, any other gets a new one that was never used. So
	// whatever is stored per id (devices, history, a remembered Home Assistant
	// sign-in) can never move to another person.
	IDs     map[int64]int64
	Removed []LocalAccount // here, but not in the file

	local []LocalAccount
	list  []BackupAccount
	sso   *BackupSSO
}

// ErrAccountsChanged: an account was added, removed or changed since the preview.
var ErrAccountsChanged = errors.New("the accounts of this Home OS changed, look at the backup again")

// PlanAccounts decides ids. Call CheckAccounts first.
func (m *Manager) PlanAccounts(local []LocalAccount, list []BackupAccount, sso *BackupSSO) (*AccountPlan, error) {
	var next int64
	if err := m.conn.QueryRow(`SELECT MAX(COALESCE((SELECT MAX(id) FROM users), 0), COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'users'), 0))`).Scan(&next); err != nil {
		return nil, err
	}
	p := &AccountPlan{IDs: map[int64]int64{}, local: local, list: list, sso: sso}
	here := map[string]int64{}
	for _, l := range local {
		here[strings.ToLower(l.Username)] = l.ID
	}
	used := map[int64]bool{}
	for _, a := range list {
		id, ok := here[strings.ToLower(a.Username)]
		if !ok {
			next++
			id = next
		}
		p.IDs[a.ID], used[id] = id, true
	}
	for _, l := range local {
		if !used[l.ID] {
			p.Removed = append(p.Removed, l)
		}
	}
	return p, nil
}

// SameAccounts fails when the accounts are not the ones of the preview any more.
func SameAccounts(tx *sql.Tx, local []LocalAccount) error {
	now, err := localAccounts(tx)
	if err != nil {
		return err
	}
	if len(now) != len(local) {
		return ErrAccountsChanged
	}
	for i := range now {
		if now[i] != local[i] {
			return ErrAccountsChanged
		}
	}
	return nil
}

// Restore replaces the accounts and the SSO configuration inside tx and signs
// everyone out. The calendar, notes, clock and settings of removed accounts go
// with them.
func (m *Manager) Restore(tx *sql.Tx, p *AccountPlan) error {
	for _, l := range p.Removed {
		if err := db.DeleteUserData(tx, l.ID); err != nil {
			return err
		}
	}
	for _, q := range []string{`DELETE FROM sessions`, `DELETE FROM users`} {
		if _, err := tx.Exec(q); err != nil {
			return err
		}
	}
	for _, a := range p.list {
		secret, err := m.seal.seal(a.TOTPSecret)
		if err != nil {
			return err
		}
		if a.TOTPSecret == "" {
			a.TOTPLast, a.BackupCodes = 0, ""
		}
		if _, err := tx.Exec(`INSERT INTO users (`+userCols+`) VALUES (?, ?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			p.IDs[a.ID], a.Username, a.PasswordHash, a.Role, a.Disabled, a.PinHash, secret,
			a.TOTPSecret != "", a.TOTPLast, a.BackupCodes, a.OIDCSubject, a.Email, a.CreatedAt, a.LastLogin, a.PinLen, a.PinAuto, a.CFBlocked); err != nil {
			return err
		}
	}
	if p.sso == nil {
		_, err := tx.Exec(`DELETE FROM settings WHERE key = ?`, oidcConfigKey)
		return err
	}
	c := p.sso.oidcConfig
	var err error
	if c.ClientSecret, err = m.seal.seal(c.ClientSecret); err != nil {
		return err
	}
	raw, err := json.Marshal(c)
	if err != nil {
		return err
	}
	return db.PutKV(tx, oidcConfigKey, string(raw))
}

// Restored runs after the transaction: nobody is signed in any more, and what is
// kept outside the account tables for removed accounts goes too.
func (m *Manager) Restored(p *AccountPlan) {
	for _, l := range p.Removed {
		for _, fn := range m.onDelete {
			fn(l.ID)
		}
	}
	m.sessionClosed()
}
