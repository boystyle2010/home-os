package auth

import (
	"net/http"
	"testing"
	"time"
)

// The PIN lock is known to the server: it closes what was opened with the session (the
// Home Assistant relay asks AdminSession), and an unlock cookie kept from before is
// worth nothing. The PIN opens it again.
func TestLockEndsAdminSession(t *testing.T) {
	m, c, _ := admins(t, 2)
	closed := 0
	m.OnSessionClosed(func() { closed++ })
	u, _ := m.st.userByName("adm0")
	id := tokenHash(c[0].cookie(sessionCookie))
	open := func() bool { return m.AdminSession(u.ID, id) }
	do := func(method, path string, body any, want int) {
		t.Helper()
		if code, r := c[0].do(method, path, body); code != want {
			t.Fatalf("%s %s: %d %v", method, path, code, r)
		}
	}
	do("POST", "/api/auth/lock", nil, 200)
	if !open() {
		t.Fatal("no PIN: there is nothing to lock")
	}
	do("PUT", "/api/account/pin", map[string]any{"password": "longpassword", "pin": "1234"}, 200)
	if !open() {
		t.Fatal("closed by setting the PIN")
	}
	old := c[0].cookie(unlockCookie)
	closed = 0
	do("POST", "/api/auth/lock", nil, 200)
	if open() || closed != 1 {
		t.Fatalf("locked: open=%v closed=%d", open(), closed)
	}
	replay, _ := http.NewRequest("GET", "/", nil)
	replay.AddCookie(&http.Cookie{Name: sessionCookie, Value: c[0].cookie(sessionCookie)})
	replay.AddCookie(&http.Cookie{Name: unlockCookie, Value: old})
	if st := m.Status(replay); !st.Locked || st.Authenticated {
		t.Fatalf("an unlock cookie from before the lock still works: %+v", st)
	}
	do("POST", "/api/auth/pin", map[string]any{"pin": "9999"}, 401)
	if open() {
		t.Fatal("open after a wrong PIN")
	}
	do("POST", "/api/auth/pin", map[string]any{"pin": "1234"}, 200)
	if !open() {
		t.Fatal("still closed after the PIN")
	}
	// Another browser of the account is not touched by the lock of this one.
	u1, _ := m.st.userByName("adm1")
	if !m.AdminSession(u1.ID, tokenHash(c[1].cookie(sessionCookie))) {
		t.Fatal("closed somebody else's session")
	}
	// The unlock ends after 12 hours, also for the relay.
	if err := m.st.setUnlockedUntil(id, time.Now().Unix()-1); err != nil || open() {
		t.Fatalf("open after the unlock ran out (%v)", err)
	}
	closed = 0
	do("POST", "/api/auth/logout", nil, 200)
	if closed != 1 {
		t.Fatal("signing out does not close it at once")
	}
}
