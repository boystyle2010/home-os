package auth

import (
	"net"
	"net/http"
	"strconv"
	"strings"
	"time"
)

// Security events: sign-ins (good and bad), PIN unlocks, and account changes. They feed
// "Sign-in history" and "Activity" in Settings → Account & security. Secrets are never logged.
const (
	evLogin         = "login"       // detail: password | sso | cloudflare | setup
	evLoginFail     = "login_fail"  // detail: password | otp | disabled
	evPinUnlock     = "pin_unlock"  // ok=false: wrong PIN
	evPinLockout    = "pin_lockout" // too many wrong PINs: signed out
	evLogout        = "logout"
	evPassword      = "password_change"
	evPinSet        = "pin_set"
	evPinOff        = "pin_off"
	evPinAuto       = "pin_auto" // detail: on | off
	evTOTPOn        = "totp_on"
	evTOTPOff       = "totp_off"
	evBackupCodes   = "backup_codes"
	evSignoutOther  = "signout_others"
	evUserCreate    = "user_create" // by an administrator; detail: the new account
	evUserUpdate    = "user_update" // detail: account + what changed
	evUserDelete    = "user_delete"
	evBackupExport  = "backup_export"  // an encrypted backup was downloaded
	evBackupRestore = "backup_restore" // detail: accounts, when they were replaced too
	evOrphans       = "orphan_delete"  // data of deleted accounts removed; detail: how many items
)

var loginKinds = []string{evLogin, evLoginFail, evPinUnlock, evPinLockout, evLogout}

const maxEvents = 5000

// Event is one line of the security log.
type Event struct {
	ID       int64  `json:"id"`
	UserID   int64  `json:"userId"`
	Username string `json:"username"`
	Kind     string `json:"kind"`
	OK       bool   `json:"ok"`
	IP       string `json:"ip"`
	Device   string `json:"device"`
	Detail   string `json:"detail,omitempty"`
	At       int64  `json:"at"`
	Current  bool   `json:"current,omitempty"` // from the browser asking
}

// displayIP is the address shown in the log. Behind a reverse proxy or Cloudflare (the
// connection comes from a private address) the forwarded client address is shown instead.
// It is for display only; rate limits use the connection address.
func displayIP(r *http.Request) string {
	host, _, err := net.SplitHostPort(r.RemoteAddr)
	if err != nil {
		host = r.RemoteAddr
	}
	if ip := net.ParseIP(host); ip != nil && (ip.IsPrivate() || ip.IsLoopback()) {
		for _, h := range []string{"CF-Connecting-IP", "X-Real-IP", "X-Forwarded-For"} {
			if v := strings.TrimSpace(strings.Split(r.Header.Get(h), ",")[0]); v != "" && net.ParseIP(v) != nil {
				return v
			}
		}
	}
	return host
}

// logEvent records an event; u may be nil (an unknown username), then name is what was typed.
func (m *Manager) logEvent(r *http.Request, u *User, name, kind string, ok bool, detail string) {
	var uid int64
	if u != nil {
		uid, name = u.ID, u.Username
	}
	name = clip(strings.TrimSpace(name), 64)
	ua := ""
	if r != nil {
		ua = clip(r.UserAgent(), 200)
	}
	ip := ""
	if r != nil {
		ip = displayIP(r)
	}
	_, err := m.conn.Exec(`INSERT INTO auth_events (user_id, username, kind, ok, ip, user_agent, detail, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		uid, name, kind, ok, ip, ua, clip(detail, 200), time.Now().Unix())
	if err == nil {
		_, _ = m.conn.Exec(`DELETE FROM auth_events WHERE id <= (SELECT MAX(id) FROM auth_events) - ?`, maxEvents)
	}
}

// LogOrphans records that the signed-in administrator removed data of deleted accounts.
func (m *Manager) LogOrphans(r *http.Request, n int) {
	m.logEvent(r, identityFrom(r).user, "", evOrphans, true, strconv.Itoa(n))
}

func clip(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

// handleActivity: GET /api/account/activity?type=logins|all&scope=me|all. Everyone sees
// their own events; administrators can ask for every account's (scope=all).
func (m *Manager) handleActivity(w http.ResponseWriter, r *http.Request) {
	u, _ := m.me(w, r)
	if u == nil {
		return
	}
	q := `SELECT id, user_id, username, kind, ok, ip, user_agent, detail, at FROM auth_events WHERE 1=1`
	var args []any
	if r.URL.Query().Get("scope") != "all" || u.Role != RoleAdmin {
		q += ` AND user_id = ?`
		args = append(args, u.ID)
	}
	if r.URL.Query().Get("type") == "logins" {
		q += ` AND kind IN (` + strings.TrimSuffix(strings.Repeat("?,", len(loginKinds)), ",") + `)`
		for _, k := range loginKinds {
			args = append(args, k)
		}
	}
	limit := 200
	if n, err := strconv.Atoi(r.URL.Query().Get("limit")); err == nil && n > 0 && n < limit {
		limit = n
	}
	q += ` ORDER BY id DESC LIMIT ` + strconv.Itoa(limit)
	rows, err := m.conn.Query(q, args...)
	if err != nil {
		fail(w, http.StatusInternalServerError, "server_error")
		return
	}
	defer rows.Close()
	myIP, myUA := displayIP(r), clip(r.UserAgent(), 200)
	out := []Event{}
	for rows.Next() {
		var e Event
		var ok int
		if err := rows.Scan(&e.ID, &e.UserID, &e.Username, &e.Kind, &ok, &e.IP, &e.Device, &e.Detail, &e.At); err != nil {
			continue
		}
		e.OK = ok != 0
		e.Current = e.IP == myIP && e.Device == myUA
		out = append(out, e)
	}
	writeJSON(w, http.StatusOK, out)
}
