package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/db"
)

func (h *home) key() string {
	h.t.Helper()
	b, err := os.ReadFile(filepath.Join(h.dir, "auth.key"))
	if err != nil {
		h.t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(b)
}

// restorePlain looks at a plain file and restores it.
func (p *person) restorePlain(file string) (int, map[string]any) {
	p.h.t.Helper()
	code, out := p.upload("/api/backup/preview", []byte(file), nil)
	if code != 200 {
		return code, out
	}
	return p.upload("/api/backup/restore", []byte(file), map[string]string{"current": "new password", "plan": out["plan"].(string)})
}

const otherMachine = `{"version":"0.19.0","settings":{"theme":"dark"},
 "apps":[{"id":"new","name":"New"}],
 "events":[{"id":"ev_1","title":"Trip","date":"2026-12-20","allDay":true,"repeat":"none","userId":7}],
 "notes":[{"id":"nt_1","body":"Milk","userId":7}],
 "worldClocks":[{"id":"ck_1","name":"Hue","tz":"UTC","userId":7}],
 "authKey":"KEY"}`

func TestBackupOfAnotherMachine(t *testing.T) {
	for name, key := range map[string]string{
		"key of another machine": base64.StdEncoding.EncodeToString(bytes.Repeat([]byte{7}, 32)),
		"broken key":             "not base64!",
	} {
		t.Run(name, func(t *testing.T) {
			h, me := empty(t, "someone")
			before := h.key()
			if code, out := me.restorePlain(strings.Replace(otherMachine, "KEY", key, 1)); code != 200 {
				t.Fatalf("restore %d %v", code, out)
			}
			if h.key() != before {
				t.Fatal("auth.key was replaced")
			}
			h = h.restart()
			// The rows belonged to account 7, which does not exist here.
			notes, _ := db.ListNotes(h.conn, 1)
			events, _ := db.ListEvents(h.conn, 1)
			apps, _ := db.ListApps(h.conn)
			if len(notes) != 1 || len(events) != 1 || len(apps) != 1 || apps[0].ID != "new" {
				t.Fatalf("data missing: %v %v %v", notes, events, apps)
			}
		})
	}
}

func TestBadBackupChangesNothing(t *testing.T) {
	h, me := empty(t, "someone")
	if code, out := me.restorePlain(`{"settings":{"a":1},"apps":[{"id":"old","name":"Old"}],"notes":[{"id":"nt_0","body":"Keep"}]}`); code != 200 {
		t.Fatalf("seed %d %v", code, out)
	}
	before, key := h.state(), h.key()
	for name, body := range map[string]string{
		"cut short":       otherMachine[:len(otherMachine)-20],
		"trailing data":   otherMachine + `{"x":1}`,
		"not a backup":    `{"hello":"world"}`,
		"settings text":   `{"settings":"x","apps":[]}`,
		"app without id":  `{"settings":{},"apps":[{"name":"x"}]}`,
		"repeated app":    `{"settings":{},"apps":[{"id":"x"},{"id":"x"}]}`,
		"bad event date":  `{"apps":[{"id":"x"}],"events":[{"id":"e","title":"T","date":"nope","allDay":true}]}`,
		"bad note colour": `{"apps":[{"id":"x"}],"notes":[{"id":"n","body":"b","color":"<b>"}]}`,
		"bad time zone":   `{"apps":[{"id":"x"}],"worldClocks":[{"id":"c","name":"n","tz":"No/Where"}]}`,
		"bad countdown":   `{"apps":[{"id":"x"}],"countdowns":[{"id":"c","title":"t","date":"x"}]}`,
	} {
		for _, path := range []string{"preview", "restore"} {
			if code, out := me.upload("/api/backup/"+path, []byte(body), map[string]string{"current": "new password"}); code != 400 || out["error"] != "backup_invalid" {
				t.Errorf("%s, %s: %d %v, want 400", name, path, code, out)
			}
		}
		if h.state() != before || h.key() != key {
			t.Fatalf("%s: the state changed", name)
		}
	}
}

// The plain file has the notes of every account: it needs the password, and the
// addresses of older versions, which asked for nothing, are gone.
func TestPlainExport(t *testing.T) {
	o := household(t)
	before := o.state()
	for name, c := range map[string]struct {
		who     *person
		current string
		code    int
	}{"nobody": {o.person(), bossPw, 401}, "no password": {o.boss, "", 401}, "wrong password": {o.boss, "nope", 401}, "right": {o.boss, bossPw, 200}} {
		b, _ := json.Marshal(map[string]string{"current": c.current})
		code, raw := c.who.send("POST", "/api/backup/export", "application/json", bytes.NewReader(b))
		if code != c.code || (code != 200) == bytes.Contains(raw, []byte("kidnote")) {
			t.Errorf("%s: %d %.200s", name, code, raw)
		}
		if bytes.Contains(raw, []byte(o.key())) || bytes.Contains(raw, []byte("authKey")) {
			t.Errorf("%s: the key is in it", name)
		}
	}
	if code, _ := o.boss.send("GET", "/api/backup/export", "", nil); code != 404 && code != 405 {
		t.Errorf("GET export: %d", code)
	}
	if code, _ := o.boss.send("POST", "/api/backup/import", "application/json", strings.NewReader(otherMachine)); code != 404 && code != 405 {
		t.Errorf("import without a preview: %d", code)
	}
	if o.state() != before {
		t.Fatal("something changed")
	}
}
