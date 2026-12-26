package db

import (
	"errors"
	"strings"
	"testing"

	"github.com/boystyle2010/home-os/internal/safeurl"
)

var badURLs = []string{"javascript:alert(1)", " JavaScript:alert(1)", "java\nscript:alert(1)", "data:text/html,x", "192.168.1.5:8080", "//evil.example"}

func TestAppURLs(t *testing.T) {
	conn, err := Init(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if err := UpsertApp(conn, App{ID: "ok", Name: "Ok", LocalURL: " http://nas:1 ", TunnelURL: "https://"}); err != nil {
		t.Fatal(err)
	}
	if a, _ := GetApp(conn, "ok"); a.LocalURL != "http://nas:1" || a.TunnelURL != "" {
		t.Fatalf("saved: %+v", a)
	}
	for _, u := range badURLs {
		for _, a := range []App{{ID: "ok", Name: "x", LocalURL: u}, {ID: "ok", Name: "x", LocalURL: "http://nas:1", TunnelURL: u}} {
			if err := UpsertApp(conn, a); !errors.Is(err, safeurl.ErrNotWeb) {
				t.Errorf("saved %q: %v", u, err)
			}
			// A backup from someone else: refused as a whole, nothing changes.
			a.ID = "evil"
			err := ImportBackup(conn, BackupPayload{Apps: []App{{ID: "fine", Name: "f", LocalURL: "http://nas:2"}, a}}, nil)
			if !errors.Is(err, ErrBadBackup) || !strings.Contains(err.Error(), "app 2") {
				t.Errorf("imported %q: %v", u, err)
			}
		}
	}
	if apps, _ := ListApps(conn); len(apps) != 1 || apps[0].Name != "Ok" {
		t.Fatalf("a refused write changed the apps: %+v", apps)
	}
	if err := ImportBackup(conn, BackupPayload{Apps: []App{{ID: "ok", Name: "Ok", LocalURL: "http://nas:1", TunnelURL: "https://"}}}, nil); err != nil {
		t.Fatalf("a backup with the empty https:// of the old form: %v", err)
	}
	// Rows written by an older version are not handed out.
	if _, err := conn.Exec(`UPDATE apps SET local_url = 'javascript:alert(1)', tunnel_url = 'https://ok.example'`); err != nil {
		t.Fatal(err)
	}
	apps, _ := ListApps(conn)
	one, _ := GetApp(conn, "ok")
	if apps[0].LocalURL != "" || one.LocalURL != "" || one.TunnelURL != "https://ok.example" {
		t.Fatalf("old row: %+v %+v", apps[0], one)
	}
}
