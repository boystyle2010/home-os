package main

import (
	"bytes"
	"database/sql"
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
)

type backupServer struct {
	t    *testing.T
	dir  string
	conn *sql.DB
	mgr  *auth.Manager
	mux  *http.ServeMux
}

func newBackupServer(t *testing.T) *backupServer {
	t.Helper()
	dir := t.TempDir()
	conn, err := db.Init(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { conn.Close() })
	mgr, err := auth.NewManager(conn, nil, dir)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := conn.Exec(`INSERT INTO users (id, username, role, created_at) VALUES (1, 'admin', 'admin', 0)`); err != nil {
		t.Fatal(err)
	}
	s := &backupServer{t: t, dir: dir, conn: conn, mgr: mgr, mux: http.NewServeMux()}
	open := func(h http.HandlerFunc) http.HandlerFunc { return h }
	registerBackup(s.mux, open, conn, mgr)
	return s
}

func (s *backupServer) key() string {
	b, err := os.ReadFile(filepath.Join(s.dir, "auth.key"))
	if err != nil {
		s.t.Fatal(err)
	}
	return base64.StdEncoding.EncodeToString(b)
}

func (s *backupServer) call(method, path, body string) (int, string) {
	w := httptest.NewRecorder()
	s.mux.ServeHTTP(w, httptest.NewRequest(method, path, strings.NewReader(body)))
	return w.Code, w.Body.String()
}

// data is the export without its date.
func (s *backupServer) data() string {
	p, err := db.ExportBackup(s.conn, "")
	if err != nil {
		s.t.Fatal(err)
	}
	var b bytes.Buffer
	b.Write(p.Settings)
	for _, a := range p.Apps {
		b.WriteString("|app " + a.ID)
	}
	for _, n := range p.Notes {
		b.WriteString("|note " + n.ID + " " + n.Body)
	}
	for _, e := range p.Events {
		b.WriteString("|event " + e.ID)
	}
	return b.String()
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
			s := newBackupServer(t)
			before := s.key()
			if code, body := s.call("POST", "/api/backup/import", strings.Replace(otherMachine, "KEY", key, 1)); code != 200 {
				t.Fatalf("import %d %s", code, body)
			}
			if s.key() != before {
				t.Fatal("auth.key was replaced")
			}
			if _, err := auth.NewManager(s.conn, nil, s.dir); err != nil {
				t.Fatalf("restart after the import: %v", err)
			}
			// The rows belonged to account 7, which does not exist here.
			notes, _ := db.ListNotes(s.conn, 1)
			events, _ := db.ListEvents(s.conn, 1)
			apps, _ := db.ListApps(s.conn)
			if len(notes) != 1 || len(events) != 1 || len(apps) != 1 || apps[0].ID != "new" {
				t.Fatalf("data missing: %v %v %v", notes, events, apps)
			}
		})
	}
}

func TestBadBackupChangesNothing(t *testing.T) {
	s := newBackupServer(t)
	if code, body := s.call("POST", "/api/backup/import", `{"settings":{"a":1},"apps":[{"id":"old","name":"Old"}],"notes":[{"id":"nt_0","body":"Keep"}]}`); code != 200 {
		t.Fatalf("seed %d %s", code, body)
	}
	before, key := s.data(), s.key()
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
		if code, out := s.call("POST", "/api/backup/import", body); code != 400 {
			t.Errorf("%s: %d %s, want 400", name, code, out)
		}
		if s.data() != before || s.key() != key {
			t.Fatalf("%s: the state changed", name)
		}
	}
}

func TestExportHasNoKey(t *testing.T) {
	s := newBackupServer(t)
	code, body := s.call("GET", "/api/backup/export", "")
	if code != 200 || strings.Contains(body, "authKey") || strings.Contains(body, s.key()) {
		t.Fatalf("export %d %s", code, body)
	}
}
