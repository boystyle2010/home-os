package auth

import (
	"fmt"
	"net/http"
	"sync"
	"testing"
)

// admins returns n signed-in administrators ("adm0" is the first account).
func admins(t *testing.T, n int) (*Manager, []*client, []string) {
	t.Helper()
	m, srv := newServer(t)
	clients := []*client{newClient(t, srv)}
	if code, r := clients[0].do("POST", "/api/auth/setup", map[string]string{"username": "adm0", "password": "longpassword", "confirm": "longpassword"}); code != 200 {
		t.Fatalf("setup: %d %v", code, r)
	}
	for i := 1; i < n; i++ {
		name := fmt.Sprintf("adm%d", i)
		if code, r := clients[0].do("POST", "/api/users", map[string]string{"username": name, "password": "longpassword", "role": "admin"}); code != 200 {
			t.Fatalf("create %s: %d %v", name, code, r)
		}
		c := newClient(t, srv)
		if code, r := c.do("POST", "/api/auth/login", map[string]any{"username": name, "password": "longpassword"}); code != 200 {
			t.Fatalf("sign in %s: %d %v", name, code, r)
		}
		clients = append(clients, c)
	}
	paths := make([]string, n)
	for i := range paths {
		u, err := m.st.userByName(fmt.Sprintf("adm%d", i))
		if err != nil {
			t.Fatal(err)
		}
		paths[i] = "/api/users/" + itoa(u.ID)
	}
	return m, clients, paths
}

// Two administrators giving up the role (or removing each other) at the same
// moment must never leave the house without one.
func TestLastAdminRace(t *testing.T) {
	cases := map[string]struct {
		method string
		body   any
		target func(i int) int
	}{
		"demote self":  {"PUT", map[string]any{"role": "user"}, func(i int) int { return i }},
		"demote other": {"PUT", map[string]any{"role": "user"}, func(i int) int { return 1 - i }},
		"disable":      {"PUT", map[string]any{"disabled": true}, func(i int) int { return 1 - i }},
		"delete":       {"DELETE", nil, func(i int) int { return 1 - i }},
	}
	for name, tc := range cases {
		t.Run(name, func(t *testing.T) {
			t.Parallel()
			m, c, path := admins(t, 2)
			for round := 0; round < 30; round++ {
				start := make(chan struct{})
				codes := make([]int, 2)
				var wg sync.WaitGroup
				for i := range c {
					wg.Add(1)
					go func() {
						defer wg.Done()
						<-start
						codes[i], _ = c[i].do(tc.method, path[tc.target(i)], tc.body)
					}()
				}
				close(start)
				wg.Wait()
				if n, err := m.st.countAdmins(); err != nil || n != 1 {
					t.Fatalf("round %d: %d administrators left, codes %v, err %v", round, n, codes, err)
				}
				if tc.method == "DELETE" {
					return // the account is gone; one round per server
				}
				if _, err := m.st.db.Exec(`UPDATE users SET role = 'admin', disabled = 0`); err != nil {
					t.Fatal(err)
				}
				for i := range c { // a disabled account was signed out
					if code, _ := c[i].do("GET", "/api/admin", nil); code != http.StatusNoContent {
						c[i].do("POST", "/api/auth/login", map[string]any{"username": fmt.Sprintf("adm%d", i), "password": "longpassword"})
					}
				}
			}
		})
	}
}

// The write itself refuses, whatever was read before it.
func TestLastAdminGuard(t *testing.T) {
	m, _, _ := admins(t, 2)
	a0, _ := m.st.userByName("adm0")
	a1, _ := m.st.userByName("adm1")
	if err := m.st.update(a1.ID, false, "", change{"role", RoleUser}); err != nil {
		t.Fatalf("one of two administrators can step down: %v", err)
	}
	for name, err := range map[string]error{
		"demote":  m.st.update(a0.ID, false, "", change{"role", RoleUser}),
		"disable": m.st.update(a0.ID, true, "", change{"disabled", true}),
		"delete":  m.st.deleteUser(a0.ID),
	} {
		if err != errLastAdmin {
			t.Errorf("%s the last administrator: %v", name, err)
		}
	}
	if s, _ := m.st.listUsers(); len(s) != 2 {
		t.Fatalf("%d accounts left", len(s))
	}
	var sessions int
	if _ = m.st.db.QueryRow(`SELECT COUNT(*) FROM sessions WHERE user_id = ?`, a0.ID).Scan(&sessions); sessions != 1 {
		t.Fatalf("a refused delete signed the administrator out (%d sessions)", sessions)
	}
	// A disabled administrator does not count, and can be removed.
	if err := m.st.update(a1.ID, false, "", change{"role", RoleAdmin}); err != nil {
		t.Fatal(err)
	}
	if err := m.st.update(a1.ID, true, "", change{"disabled", true}); err != nil {
		t.Fatal(err)
	}
	if err := m.st.update(a0.ID, false, "", change{"role", RoleUser}); err != errLastAdmin {
		t.Fatalf("a disabled administrator was counted: %v", err)
	}
	if err := m.st.deleteUser(a1.ID); err != nil {
		t.Fatalf("delete a disabled administrator: %v", err)
	}
	if err := m.st.update(a1.ID, false, "", change{"role", RoleUser}); err != errNotFound {
		t.Fatalf("missing account: %v", err)
	}
}
