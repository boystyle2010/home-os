package auth

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
)

// Deleting an account takes its calendar, notes, clock and settings with it, and
// leaves everybody else's.
func TestDeleteUserRemovesData(t *testing.T) {
	m, c, paths := admins(t, 2)
	u0, _ := m.st.userByName("adm0")
	u1, _ := m.st.userByName("adm1")
	for _, id := range []int64{u0.ID, u1.ID} {
		if _, err := db.SaveEvent(m.conn, id, db.Event{Title: "Dentist", Date: "2026-12-30", AllDay: true}); err != nil {
			t.Fatal(err)
		}
		if _, err := db.SaveNote(m.conn, id, db.Note{Body: "private"}); err != nil {
			t.Fatal(err)
		}
		item, err := db.DecodeClockItem("timer", []byte(`{"durationMs":60000}`))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.SaveClockItem(m.conn, id, "timer", "", item); err != nil {
			t.Fatal(err)
		}
		if err := db.SaveSettingsJSON(m.conn, id, `{"lang":"en"}`); err != nil {
			t.Fatal(err)
		}
	}
	var gone []int64
	m.OnUserDeleted(func(id int64) { gone = append(gone, id) })
	if code, r := c[0].do("DELETE", paths[1], nil); code != 200 {
		t.Fatalf("delete: %d %v", code, r)
	}
	if len(gone) != 1 || gone[0] != u1.ID {
		t.Fatalf("cleanup called for %v", gone)
	}
	for id, want := range map[int64]int{u0.ID: 1, u1.ID: 0} {
		for _, tbl := range []string{"cal_events", "notes", "clock_items"} {
			var n int
			if err := m.conn.QueryRow(`SELECT COUNT(*) FROM `+tbl+` WHERE user_id = ?`, id).Scan(&n); err != nil || n != want {
				t.Errorf("%s of account %d: %d rows, want %d (%v)", tbl, id, n, want, err)
			}
		}
		var n int
		_ = m.conn.QueryRow(`SELECT COUNT(*) FROM settings WHERE key = ?`, "ui_config:"+itoa(id)).Scan(&n)
		if n != want {
			t.Errorf("settings of account %d: %d, want %d", id, n, want)
		}
	}
}

// One request, one result: a refused field must not leave the others changed.
func TestUpdateUserIsAllOrNothing(t *testing.T) {
	m, c, paths := admins(t, 2)
	before, _ := m.st.userByName("adm1")
	for name, tc := range map[string]struct {
		body map[string]any
		code int
	}{
		"weak password": {map[string]any{"role": "user", "disabled": true, "password": "short"}, 400},
		"unknown role":  {map[string]any{"role": "king", "password": "anotherpassword"}, 400},
	} {
		if code, r := c[0].do("PUT", paths[1], tc.body); code != tc.code {
			t.Fatalf("%s: %d %v", name, code, r)
		}
		if u, _ := m.st.userByName("adm1"); *u != *before {
			t.Fatalf("%s: refused, but the account changed: %+v", name, u)
		}
	}
	// The last administrator: role refused, so the new password must not be set either.
	if code, _ := c[0].do("PUT", paths[1], map[string]any{"role": "user"}); code != 200 {
		t.Fatal("demote adm1")
	}
	me, _ := m.st.userByName("adm0")
	if code, r := c[0].do("PUT", paths[0], map[string]any{"role": "user", "password": "anotherpassword", "resetPin": true}); code != 409 || r["error"] != "last_admin" {
		t.Fatalf("last administrator: %d %v", code, r)
	}
	if u, _ := m.st.userByName("adm0"); *u != *me {
		t.Fatal("refused, but the last administrator changed")
	}
	if code, _ := c[0].do("GET", "/api/account", nil); code != 200 {
		t.Fatal("refused, but signed out")
	}
	// Accepted: everything at once, and the account is signed out.
	if code, r := c[0].do("PUT", paths[1], map[string]any{"role": "admin", "password": "anotherpassword"}); code != 200 || r["role"] != "admin" {
		t.Fatalf("update: %d %v", code, r)
	}
	if code, _ := c[1].do("GET", "/api/account", nil); code != 401 {
		t.Fatal("a new password must sign the account out")
	}
}

// ssoServer is a Home OS with one administrator and SSO that makes accounts.
func ssoServer(t *testing.T, extra map[string]any) (*Manager, *httptest.Server, *fakeIdP, *client) {
	t.Helper()
	m, srv := newServer(t)
	idp := newFakeIdP(t)
	admin := newClient(t, srv)
	admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	cfg := map[string]any{"enabled": true, "issuer": idp.srv.URL, "clientId": "home-os", "clientSecret": "s", "autoCreate": true}
	for k, v := range extra {
		cfg[k] = v
	}
	if code, r := admin.do("PUT", "/api/auth/oidc/config", cfg); code != 200 {
		t.Fatalf("config: %d %v", code, r)
	}
	return m, srv, idp, admin
}

// An SSO account without a password proves itself at the provider again before a
// security change; a "keep me signed in" session of last week is not enough.
func TestReauthWithoutPassword(t *testing.T) {
	m, srv, idp, _ := ssoServer(t, nil)
	mai := map[string]any{"sub": "u1", "preferred_username": "mai"}
	c := newClient(t, srv)
	if loc := idp.signIn(t, c, mai); loc != "/" {
		t.Fatal(loc)
	}
	age := func(d time.Duration) {
		if _, err := m.conn.Exec(`UPDATE sessions SET auth_at = ? WHERE user_id = (SELECT id FROM users WHERE username = 'mai')`, time.Now().Add(-d).Unix()); err != nil {
			t.Fatal(err)
		}
	}
	actions := map[string]struct {
		method, path string
		body         map[string]any
	}{
		"password":     {"PUT", "/api/account/password", map[string]any{"new": "stolen-password", "confirm": "stolen-password"}},
		"PIN":          {"PUT", "/api/account/pin", map[string]any{"pin": "1234"}},
		"2FA":          {"POST", "/api/account/totp/setup", map[string]any{}},
		"2FA off":      {"POST", "/api/account/totp/disable", map[string]any{}},
		"backup codes": {"POST", "/api/account/totp/backup-codes", map[string]any{}},
	}
	age(time.Hour)
	before, _ := m.st.userByName("mai")
	for name, a := range actions {
		if code, r := c.do(a.method, a.path, a.body); code != 403 || r["error"] != "reauth_required" {
			t.Errorf("%s with an old session: %d %v", name, code, r)
		}
	}
	if u, _ := m.st.userByName("mai"); *u != *before {
		t.Fatal("an old session changed the account")
	}

	// Signing in again: asks the provider for the password and replaces the session.
	idp.path = "/api/account/reauth"
	old := c.cookie(sessionCookie)
	if loc := idp.signIn(t, c, mai); loc != "/?show=security" || idp.query.Get("prompt") != "login" {
		t.Fatalf("reauth: %s prompt=%q", loc, idp.query.Get("prompt"))
	}
	if c.cookie(sessionCookie) == old {
		t.Fatal("same session")
	}
	if _, err := m.st.sessionByToken(old); err == nil {
		t.Fatal("the replaced session still works")
	}
	var remember int
	_ = m.conn.QueryRow(`SELECT remember FROM sessions WHERE id = ?`, tokenHash(c.cookie(sessionCookie))).Scan(&remember)
	if remember != 1 {
		t.Fatal("keep me signed in was lost")
	}
	// The provider did not ask again (auth_time is old): still not proved.
	stale := map[string]any{"sub": "u1", "auth_time": time.Now().Add(-48 * time.Hour).Unix()}
	idp.signIn(t, c, stale)
	if code, r := c.do("PUT", "/api/account/pin", map[string]any{"pin": "1234"}); code != 403 {
		t.Fatalf("old auth_time: %d %v", code, r)
	}
	// Another SSO account cannot stand in, and the browser stays signed in as mai.
	if loc := idp.signIn(t, c, map[string]any{"sub": "u2", "preferred_username": "lan"}); loc != "/?show=security&sso_error=sso_other_account" {
		t.Fatalf("other account: %s", loc)
	}
	if c.status()["user"].(map[string]any)["username"] != "mai" {
		t.Fatal("switched account")
	}
	idp.signIn(t, c, mai)
	if code, r := c.do("PUT", "/api/account/password", actions["password"].body); code != 200 {
		t.Fatalf("fresh sign-in: %d %v", code, r)
	}
	// With a password it is the password that counts, not the age of the session.
	age(time.Hour)
	if code, _ := c.do("PUT", "/api/account/pin", map[string]any{"pin": "1234", "password": "stolen-password"}); code != 200 {
		t.Fatalf("password: %d", code)
	}
	if code, r := newClient(t, srv).do("GET", "/api/account/reauth", nil); code != 401 {
		t.Fatalf("reauth when signed out: %d %v", code, r)
	}
}

func (c *client) cookie(name string) string {
	u, _ := url.Parse(c.srv.URL)
	for _, k := range c.c.Jar.Cookies(u) {
		if k.Name == name {
			return k.Value
		}
	}
	return ""
}

// A session Cloudflare Access made proves nothing at the SSO provider.
func TestAccessSessionIsNotReauth(t *testing.T) {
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
	if _, err := m.st.createUser("mai", "", RoleUser, "iss|u1", "me@example.com"); err != nil {
		t.Fatal(err)
	}
	c := newClient(t, srv)
	if s := c.status(); s["authenticated"] != true {
		t.Fatalf("Access sign-in: %v", s)
	}
	if code, r := c.do("PUT", "/api/account/password", map[string]any{"new": "stolen-password", "confirm": "stolen-password"}); code != 403 || r["error"] != "reauth_required" {
		t.Fatalf("password through Access: %d %v", code, r)
	}
}

// Without "email_verified": true an SSO email is only what somebody typed.
func TestUnverifiedEmailDoesNotLink(t *testing.T) {
	m, srv, idp, _ := ssoServer(t, map[string]any{"linkByEmail": true})
	if err := m.st.set(1, "email", "boss@example.com"); err != nil {
		t.Fatal(err)
	}
	c := newClient(t, srv)
	if loc := idp.signIn(t, c, map[string]any{"sub": "evil", "email": "boss@example.com", "preferred_username": "evil"}); !strings.HasSuffix(loc, "sso_email_unverified") {
		t.Fatalf("no claim: %s", loc)
	}
	if u, _ := m.st.userByName("boss"); u.SSO || c.status()["signedIn"] == true {
		t.Fatal("linked to the administrator")
	}
	if n, _ := m.st.countUsers(); n != 1 {
		t.Fatalf("%d accounts", n)
	}
	// Claimed unverified: an account of its own, without the address (Cloudflare Access signs in by it).
	if loc := idp.signIn(t, c, map[string]any{"sub": "evil", "email": "boss@example.com", "email_verified": false, "preferred_username": "evil"}); loc != "/" {
		t.Fatal(loc)
	}
	if u, _ := m.st.userByName("evil"); u == nil || u.Email != "" || u.Role != RoleUser {
		t.Fatalf("%+v", u)
	}
	if loc := idp.signIn(t, newClient(t, srv), map[string]any{"sub": "real", "email": "boss@example.com", "email_verified": true}); loc != "/" {
		t.Fatal(loc)
	}
	if u, _ := m.st.userByName("boss"); !u.SSO {
		t.Fatal("a verified email should link")
	}
}

func TestAdminSession(t *testing.T) {
	m, c, paths := admins(t, 2)
	u, _ := m.st.userByName("adm1")
	id := func() string { return tokenHash(c[1].cookie(sessionCookie)) }
	login := func() {
		c[1].do("POST", "/api/auth/login", map[string]any{"username": "adm1", "password": "longpassword"})
		if !m.AdminSession(u.ID, id()) {
			t.Fatal("a signed-in administrator is refused")
		}
	}
	login()
	if m.AdminSession(1, id()) || m.AdminSession(u.ID, "") {
		t.Fatal("session of somebody else")
	}
	s := id()
	c[1].do("POST", "/api/auth/logout", nil)
	if m.AdminSession(u.ID, s) {
		t.Fatal("still valid after signing out")
	}
	for name, body := range map[string]map[string]any{"demoted": {"role": "user"}, "disabled": {"disabled": true}, "new password": {"password": "longpassword"}} {
		c[0].do("PUT", paths[1], map[string]any{"role": "admin", "disabled": false})
		login()
		if code, r := c[0].do("PUT", paths[1], body); code != 200 {
			t.Fatalf("%s: %d %v", name, code, r)
		}
		if m.AdminSession(u.ID, id()) {
			t.Errorf("%s: still valid", name)
		}
	}
	c[0].do("PUT", paths[1], map[string]any{"role": "admin", "disabled": false})
	login()
	_, _ = m.conn.Exec(`UPDATE sessions SET expires_at = ?`, time.Now().Unix()-1)
	if m.AdminSession(u.ID, id()) {
		t.Fatal("still valid after it expired")
	}
}
