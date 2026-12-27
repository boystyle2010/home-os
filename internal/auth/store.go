package auth

import (
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	username      TEXT NOT NULL UNIQUE COLLATE NOCASE,
	password_hash TEXT NOT NULL DEFAULT '',
	role          TEXT NOT NULL DEFAULT 'user',
	disabled      INTEGER NOT NULL DEFAULT 0,
	pin_hash      TEXT NOT NULL DEFAULT '',
	totp_secret   TEXT NOT NULL DEFAULT '',
	totp_pending  TEXT NOT NULL DEFAULT '',
	totp_enabled  INTEGER NOT NULL DEFAULT 0,
	totp_last     INTEGER NOT NULL DEFAULT 0,
	backup_codes  TEXT NOT NULL DEFAULT '',
	oidc_subject  TEXT NOT NULL DEFAULT '',
	email         TEXT NOT NULL DEFAULT '',
	created_at    INTEGER NOT NULL DEFAULT 0,
	last_login    INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
	id           TEXT PRIMARY KEY,
	user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
	remember     INTEGER NOT NULL DEFAULT 0,
	created_at   INTEGER NOT NULL,
	expires_at   INTEGER NOT NULL,
	last_seen    INTEGER NOT NULL DEFAULT 0,
	pin_failures INTEGER NOT NULL DEFAULT 0,
	user_agent   TEXT NOT NULL DEFAULT '',
	ip           TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS auth_events (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	user_id    INTEGER NOT NULL DEFAULT 0,
	username   TEXT NOT NULL DEFAULT '',
	kind       TEXT NOT NULL,
	ok         INTEGER NOT NULL DEFAULT 1,
	ip         TEXT NOT NULL DEFAULT '',
	user_agent TEXT NOT NULL DEFAULT '',
	detail     TEXT NOT NULL DEFAULT '',
	at         INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_events_user ON auth_events(user_id, at);
`

// Columns added after the first release of accounts (ALTER fails harmlessly when they exist).
var migrations = []string{
	`ALTER TABLE users ADD COLUMN pin_len INTEGER NOT NULL DEFAULT 0`,
	`ALTER TABLE users ADD COLUMN pin_auto INTEGER NOT NULL DEFAULT 0`,
	// Set by a PIN lockout: Cloudflare Access no longer signs this account in on
	// its own until a password / SSO sign-in (else every lockout is undone by it).
	`ALTER TABLE users ADD COLUMN cf_blocked INTEGER NOT NULL DEFAULT 0`,
	// When the password or the SSO provider last proved who this is. 0 = not known
	// (a session made by Cloudflare Access, or before this column existed).
	`ALTER TABLE sessions ADD COLUMN auth_at INTEGER NOT NULL DEFAULT 0`,
	// Until when the PIN is considered entered (0 = locked). The browser's unlock
	// cookie alone does not tell the server that the screen was locked.
	`ALTER TABLE sessions ADD COLUMN unlocked_until INTEGER NOT NULL DEFAULT 0`,
}

const (
	RoleAdmin = "admin"
	RoleUser  = "user"
)

// User is an account. Secrets never leave the package.
type User struct {
	ID          int64  `json:"id"`
	Username    string `json:"username"`
	Role        string `json:"role"`
	Disabled    bool   `json:"disabled"`
	PinEnabled  bool   `json:"pinEnabled"`
	TOTPEnabled bool   `json:"totpEnabled"`
	HasPassword bool   `json:"hasPassword"`
	SSO         bool   `json:"sso"`
	Email       string `json:"email,omitempty"`
	CreatedAt   int64  `json:"createdAt"`
	LastLogin   int64  `json:"lastLogin"`
	// PinAuto: unlock as soon as the last digit of the PIN is typed (no OK). PinLength is
	// only sent with it, so the lock screen knows when the PIN is complete.
	PinAuto   bool `json:"pinAuto"`
	PinLength int  `json:"pinLength,omitempty"`

	passwordHash string
	pinHash      string
	totpSecret   string
	totpPending  string
	totpLast     int64
	backupCodes  string
	oidcSubject  string
	pinLen       int
	cfBlocked    bool
}

var (
	errNotFound   = errors.New("not found")
	usernameRE    = regexp.MustCompile(`^[A-Za-z0-9._@-]{3,32}$`)
	pinRE         = regexp.MustCompile(`^[0-9]{4,6}$`)
	minPasswordLn = 8
)

func validUsername(u string) bool { return usernameRE.MatchString(u) }
func validPIN(p string) bool      { return pinRE.MatchString(p) }
func validPassword(p string) bool { return len(p) >= minPasswordLn && len(p) <= 256 }

const userCols = `id, username, password_hash, role, disabled, pin_hash, totp_secret, totp_pending,
	totp_enabled, totp_last, backup_codes, oidc_subject, email, created_at, last_login, pin_len, pin_auto, cf_blocked`

func scanUser(row interface{ Scan(...any) error }) (*User, error) {
	u := &User{}
	var disabled, totp, pinLen, pinAuto, cfBlocked int
	err := row.Scan(&u.ID, &u.Username, &u.passwordHash, &u.Role, &disabled, &u.pinHash, &u.totpSecret,
		&u.totpPending, &totp, &u.totpLast, &u.backupCodes, &u.oidcSubject, &u.Email, &u.CreatedAt, &u.LastLogin, &pinLen, &pinAuto, &cfBlocked)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	u.Disabled = disabled != 0
	u.TOTPEnabled = totp != 0
	u.PinEnabled = u.pinHash != ""
	u.HasPassword = u.passwordHash != ""
	u.SSO = u.oidcSubject != ""
	u.pinLen = pinLen
	u.cfBlocked = cfBlocked != 0
	u.PinAuto = pinAuto != 0 && u.PinEnabled
	if u.PinAuto && pinLen > 0 {
		u.PinLength = pinLen
	}
	return u, nil
}

type store struct{ db *sql.DB }

func (s *store) init() error {
	if _, err := s.db.Exec(schema); err != nil {
		return err
	}
	for _, q := range migrations {
		if _, err := s.db.Exec(q); err != nil && !strings.Contains(err.Error(), "duplicate column") {
			return err
		}
	}
	return nil
}

func (s *store) countUsers() (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM users`).Scan(&n)
	return n, err
}

func (s *store) countAdmins() (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT COUNT(*) FROM users WHERE role = 'admin' AND disabled = 0`).Scan(&n)
	return n, err
}

func (s *store) userByID(id int64) (*User, error) {
	return scanUser(s.db.QueryRow(`SELECT `+userCols+` FROM users WHERE id = ?`, id))
}

func (s *store) userByName(name string) (*User, error) {
	return scanUser(s.db.QueryRow(`SELECT `+userCols+` FROM users WHERE username = ?`, strings.TrimSpace(name)))
}

func (s *store) userByOIDC(subject string) (*User, error) {
	if subject == "" {
		return nil, errNotFound
	}
	return scanUser(s.db.QueryRow(`SELECT `+userCols+` FROM users WHERE oidc_subject = ?`, subject))
}

// userByEmailOrName finds an account whose email or username is email (any case).
func (s *store) userByEmailOrName(email string) (*User, error) {
	return scanUser(s.db.QueryRow(`SELECT `+userCols+` FROM users WHERE email = ? COLLATE NOCASE OR username = ? ORDER BY id LIMIT 1`, email, email))
}

func (s *store) listUsers() ([]*User, error) {
	rows, err := s.db.Query(`SELECT ` + userCols + ` FROM users ORDER BY id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []*User
	for rows.Next() {
		u, err := scanUser(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, u)
	}
	return out, rows.Err()
}

func (s *store) createUser(username, passwordHash, role, oidcSubject, email string) (*User, error) {
	res, err := s.db.Exec(`INSERT INTO users (username, password_hash, role, oidc_subject, email, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		username, passwordHash, role, oidcSubject, email, time.Now().Unix())
	if err != nil {
		if strings.Contains(err.Error(), "UNIQUE") {
			return nil, errUsernameTaken
		}
		return nil, err
	}
	id, _ := res.LastInsertId()
	return s.userByID(id)
}

var errUsernameTaken = errors.New("username taken")

// set updates one column of a user. Column names are fixed strings from this package.
func (s *store) set(id int64, column string, value any) error {
	_, err := s.db.Exec(`UPDATE users SET `+column+` = ? WHERE id = ?`, value, id)
	return err
}

var errLastAdmin = errors.New("last administrator")

// keepsAdmin is true when the row can stop being an enabled administrator. It is
// part of the UPDATE or DELETE itself: a count made before the write lets two
// requests both pass and leave nobody in charge.
const keepsAdmin = `(role != 'admin' OR disabled != 0 OR
	EXISTS (SELECT 1 FROM users o WHERE o.role = 'admin' AND o.disabled = 0 AND o.id != users.id))`

type execer interface {
	Exec(query string, args ...any) (sql.Result, error)
	QueryRow(query string, args ...any) *sql.Row
}

// guarded runs a write that ends with "id = ? AND keepsAdmin" and explains why
// it changed nothing.
func guarded(q execer, id int64, query string, args ...any) error {
	res, err := q.Exec(query+` WHERE id = ? AND `+keepsAdmin, append(args, id)...)
	if err != nil {
		return err
	}
	if n, err := res.RowsAffected(); err != nil || n > 0 {
		return err
	}
	var found int
	if err := q.QueryRow(`SELECT COUNT(*) FROM users WHERE id = ?`, id).Scan(&found); err != nil {
		return err
	}
	if found == 0 {
		return errNotFound
	}
	return errLastAdmin
}

// change is one column of a user. Column names are fixed strings from this package.
type change struct {
	col string
	val any
}

// update writes all changes of a user in one statement, so a refused or failed
// request changes nothing. signOut also ends the user's sessions except keepID.
func (s *store) update(id int64, signOut bool, keepID string, changes ...change) error {
	var sets []string
	var args []any
	demotes := false
	for _, c := range changes {
		sets = append(sets, c.col+" = ?")
		args = append(args, c.val)
		demotes = demotes || (c.col == "role" && c.val != RoleAdmin) || (c.col == "disabled" && c.val != false)
	}
	query := `UPDATE users SET ` + strings.Join(sets, ", ")
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if demotes {
		err = guarded(tx, id, query, args...)
	} else {
		var res sql.Result
		if res, err = tx.Exec(query+` WHERE id = ?`, append(args, id)...); err == nil {
			if n, _ := res.RowsAffected(); n == 0 {
				err = errNotFound
			}
		}
	}
	if err != nil {
		return err
	}
	if signOut {
		if _, err := tx.Exec(`DELETE FROM sessions WHERE user_id = ? AND id != ?`, id, keepID); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// deleteUser removes the account with its sessions, calendar, notes, clock and settings.
func (s *store) deleteUser(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := guarded(tx, id, `DELETE FROM users`); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM sessions WHERE user_id = ?`, id); err != nil {
		return err
	}
	if err := db.DeleteUserData(tx, id); err != nil {
		return err
	}
	return tx.Commit()
}

// ---- sessions ----

type session struct {
	ID          string
	UserID      int64
	Remember    bool
	ExpiresAt   int64
	PinFailures int
	AuthAt      int64
	Unlocked    int64 // unlocked until (unix); only matters with a PIN
}

func tokenHash(token string) string {
	sum := sha256.Sum256([]byte(token))
	return hex.EncodeToString(sum[:])
}

func randomToken() (string, error) {
	b := make([]byte, 32)
	if _, err := rand.Read(b); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(b), nil
}

// createSession stores a new session and returns the token for the cookie
// (only its SHA-256 is stored, so a database copy cannot be replayed).
func (s *store) createSession(userID int64, remember bool, ttl time.Duration, ua, ip string, authAt int64) (string, *session, error) {
	tok, err := randomToken()
	if err != nil {
		return "", nil, err
	}
	now := time.Now()
	sess := &session{ID: tokenHash(tok), UserID: userID, Remember: remember, ExpiresAt: now.Add(ttl).Unix(), AuthAt: authAt}
	if len(ua) > 200 {
		ua = ua[:200]
	}
	_, err = s.db.Exec(`INSERT INTO sessions (id, user_id, remember, created_at, expires_at, last_seen, user_agent, ip, auth_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		sess.ID, userID, remember, now.Unix(), sess.ExpiresAt, now.Unix(), ua, ip, authAt)
	if err != nil {
		return "", nil, err
	}
	_, _ = s.db.Exec(`DELETE FROM sessions WHERE expires_at < ?`, now.Unix())
	return tok, sess, nil
}

func (s *store) sessionByToken(token string) (*session, error) {
	if token == "" {
		return nil, errNotFound
	}
	sess := &session{}
	var remember int
	err := s.db.QueryRow(`SELECT id, user_id, remember, expires_at, pin_failures, auth_at, unlocked_until FROM sessions WHERE id = ?`, tokenHash(token)).
		Scan(&sess.ID, &sess.UserID, &remember, &sess.ExpiresAt, &sess.PinFailures, &sess.AuthAt, &sess.Unlocked)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, errNotFound
	}
	if err != nil {
		return nil, err
	}
	if time.Now().Unix() >= sess.ExpiresAt {
		_ = s.deleteSession(sess.ID)
		return nil, errNotFound
	}
	sess.Remember = remember != 0
	return sess, nil
}

func (s *store) setUnlockedUntil(id string, until int64) error {
	_, err := s.db.Exec(`UPDATE sessions SET unlocked_until = ? WHERE id = ?`, until, id)
	return err
}

func (s *store) deleteSession(id string) error {
	_, err := s.db.Exec(`DELETE FROM sessions WHERE id = ?`, id)
	return err
}

// deleteUserSessions signs a user out everywhere, except keepID ("" = all).
func (s *store) deleteUserSessions(userID int64, keepID string) error {
	_, err := s.db.Exec(`DELETE FROM sessions WHERE user_id = ? AND id != ?`, userID, keepID)
	return err
}

func (s *store) pinFailures(id string) (int, error) {
	var n int
	err := s.db.QueryRow(`SELECT pin_failures FROM sessions WHERE id = ?`, id).Scan(&n)
	return n, err
}

func (s *store) setPinFailures(id string, n int) error {
	_, err := s.db.Exec(`UPDATE sessions SET pin_failures = ? WHERE id = ?`, n, id)
	return err
}

func (s *store) touchSession(id string) {
	_, _ = s.db.Exec(`UPDATE sessions SET last_seen = ? WHERE id = ?`, time.Now().Unix(), id)
}
