package auth

import (
	"encoding/json"
	"net/http"
	"testing"
)

func (c *client) events(query string) []Event {
	c.t.Helper()
	res, err := c.c.Get(c.srv.URL + "/api/account/activity" + query)
	if err != nil {
		c.t.Fatal(err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		c.t.Fatalf("activity: %d", res.StatusCode)
	}
	var out []Event
	if err := json.NewDecoder(res.Body).Decode(&out); err != nil {
		c.t.Fatal(err)
	}
	return out
}

func TestEventsAndPinAuto(t *testing.T) {
	_, srv := newServer(t)
	admin := newClient(t, srv)
	admin.do("POST", "/api/auth/setup", map[string]string{"username": "boss", "password": "longpassword", "confirm": "longpassword"})
	admin.do("POST", "/api/users", map[string]string{"username": "kid", "password": "kidpassword"})

	kid := newClient(t, srv)
	kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "wrongpass"})
	kid.do("POST", "/api/auth/login", map[string]any{"username": "kid", "password": "kidpassword"})
	kid.do("PUT", "/api/account/pin", map[string]string{"password": "kidpassword", "pin": "24680"})

	ev := kid.events("?type=logins")
	if len(ev) != 2 || ev[0].Kind != evLogin || !ev[0].OK || ev[1].Kind != evLoginFail || ev[1].OK || !ev[0].Current {
		t.Fatalf("kid sign-in history: %+v", ev)
	}
	if all := kid.events(""); len(all) != 3 || all[0].Kind != evPinSet {
		t.Fatalf("kid activity: %+v", all)
	}
	// A user never sees other accounts' events, even when asking for all of them.
	for _, e := range kid.events("?scope=all") {
		if e.Username != "kid" {
			t.Fatalf("kid sees %s's event", e.Username)
		}
	}
	// The administrator can see everyone's.
	seen := map[string]bool{}
	for _, e := range admin.events("?scope=all") {
		seen[e.Username] = true
	}
	if !seen["kid"] || !seen["boss"] {
		t.Fatalf("admin scope=all: %v", seen)
	}

	// Auto unlock: the status tells the lock screen the PIN's length only when it is on.
	if code, u := kid.do("PUT", "/api/account/pin-auto", map[string]bool{"enabled": true}); code != 200 || u["pinAuto"] != true || u["pinLength"] != float64(5) {
		t.Fatalf("pin-auto on: %d %v", code, u)
	}
	kid.do("POST", "/api/auth/lock", nil)
	st := kid.status()
	if user, _ := st["user"].(map[string]any); st["locked"] != true || user["pinLength"] != float64(5) {
		t.Fatalf("locked status: %v", st)
	}
	if code, r := kid.do("POST", "/api/auth/pin", map[string]string{"pin": "24680"}); code != 200 {
		t.Fatalf("unlock: %d %v", code, r)
	}
	kid.do("PUT", "/api/account/pin-auto", map[string]bool{"enabled": false})
	if user, _ := kid.status()["user"].(map[string]any); user["pinAuto"] != false || user["pinLength"] != nil {
		t.Fatalf("pin length sent while auto unlock is off: %v", user)
	}
}
