package main

import (
	"testing"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/docker"
	"github.com/boystyle2010/home-os/internal/serverconf"
)

func TestCoreOf(t *testing.T) {
	cases := []struct {
		c    docker.ContainerInfo
		want string
	}{
		{docker.ContainerInfo{RawName: "appmanager-pro", Image: "ghcr.io/boystyle2010/appmanager-pro:latest"}, "apps"},
		{docker.ContainerInfo{RawName: "omnidrive-pro", Image: "ghcr.io/boystyle2010/omnidrive-pro-docker:latest"}, "files"},
		{docker.ContainerInfo{RawName: "drive", Image: "x/y", Labels: map[string]string{"homeos.core": "files"}}, "files"},
		{docker.ContainerInfo{RawName: "omnidrive-pro", Image: "x", Labels: map[string]string{"homeos.core": "no"}}, ""},
		{docker.ContainerInfo{RawName: "nginx", Image: "nginx"}, ""},
		{docker.ContainerInfo{RawName: "ubuntu-update-gui", Image: "ghcr.io/boystyle2010/ubuntu-update:latest"}, "system"},
		{docker.ContainerInfo{RawName: "host-updates", Image: "x/y", Labels: map[string]string{"homeos.core": "system"}}, "system"},
		{docker.ContainerInfo{RawName: "backup-manager", Image: "ghcr.io/boystyle2010/backup-manager:latest"}, "backup"},
		{docker.ContainerInfo{RawName: "casaos-backup-manager", Image: "ghcr.io/boystyle2010/casaos-backup-manager:latest"}, "backup"},
		{docker.ContainerInfo{RawName: "snapshots", Image: "x/y", Labels: map[string]string{"homeos.core": "backup"}}, "backup"},
	}
	for _, tc := range cases {
		if got := coreOf(tc.c); got != tc.want {
			t.Errorf("coreOf(%s) = %q, want %q", tc.c.RawName, got, tc.want)
		}
	}
}

// A renamed core app whose container was recreated (new ID) must find it again.
func TestFindMovedContainer(t *testing.T) {
	cs := []docker.ContainerInfo{
		{ID: "new-am", RawName: "appmanager-pro", Image: "ghcr.io/boystyle2010/appmanager-pro:latest", LocalURL: "http://192.168.1.10:8781"},
		{ID: "new-od", RawName: "omnidrive", Image: "ghcr.io/boystyle2010/omnidrive-pro-docker:latest", LocalURL: "http://192.168.1.10:8099"},
		{ID: "other", RawName: "nginx", Image: "nginx", LocalURL: "http://192.168.1.10:8080"},
	}
	none := map[string]bool{}
	// same published address
	if c := findMovedContainer(cs, db.App{Name: "My files", LocalURL: "http://192.168.1.10:8099"}, none); c == nil || c.ID != "new-od" {
		t.Fatalf("by address: %+v", c)
	}
	// renamed AppManager, address changed: found by its icon / name
	if c := findMovedContainer(cs, db.App{Name: "App Manager", Icon: "hos:appmanager", LocalURL: "http://10.0.0.5:9000"}, none); c == nil || c.ID != "new-am" {
		t.Fatalf("by core: %+v", c)
	}
	if c := findMovedContainer(cs, db.App{Name: "App Manager", Icon: "box"}, none); c == nil || c.ID != "new-am" {
		t.Fatalf("by name: %+v", c)
	}
	// a container another app already owns is not taken
	if c := findMovedContainer(cs, db.App{Name: "App Manager", Icon: "hos:appmanager"}, map[string]bool{"new-am": true}); c != nil {
		t.Fatalf("claimed container taken: %+v", c)
	}
	// an ordinary renamed app with an unknown address stays unmatched
	if c := findMovedContainer(cs, db.App{Name: "Web", LocalURL: "http://192.168.1.10:9999"}, none); c != nil {
		t.Fatalf("unexpected match: %+v", c)
	}
	uu := append(cs, docker.ContainerInfo{ID: "new-uu", RawName: "ubuntu-update-gui", Image: "ghcr.io/boystyle2010/ubuntu-update:latest"})
	if c := findMovedContainer(uu, db.App{Name: "Updates", Icon: "hos:ubuntu-update"}, none); c == nil || c.ID != "new-uu" {
		t.Fatalf("ubuntu update by core: %+v", c)
	}
	if coreName("apps") != "App Manager" || coreName("files") != "Files" || coreName("system") != "Ubuntu Update" || coreName("backup") != "Backup Manager" || coreName("") != "" {
		t.Fatal("coreName")
	}
}

// Any spelling of an OmniDrive container name makes it the core Files app.
func TestCoreOfOmniDriveNames(t *testing.T) {
	for _, n := range []string{"omnidrive", "omnidrive pro", "OmniDrive", "Omnidrive", "OmniDrive Pro", "Omnidrive Pro", "Omnidrive pro", "omnidrive-pro", "omnidrive_pro_docker", "OMNIDRIVE"} {
		if got := coreOf(docker.ContainerInfo{RawName: n, Image: "example/fileserver:latest"}); got != "files" {
			t.Errorf("coreOf(%q) = %q, want files", n, got)
		}
		if c := findMovedContainer([]docker.ContainerInfo{{ID: "x", RawName: "omnidrive"}}, db.App{Name: n}, map[string]bool{}); c == nil {
			t.Errorf("renamed app %q not matched to the OmniDrive container", n)
		}
	}
}

func TestWithHomeAssistant(t *testing.T) {
	saved := map[string]db.App{}
	save := func(a db.App) error { saved[a.ID] = a; return nil }
	removed := ""
	remove := func(id string) error { removed = id; delete(saved, id); return nil }
	apps := []db.App{{ID: "a", Name: "A"}}
	on := serverconf.HomeAssistant{Enabled: true, URL: "http://192.168.1.20:8123"}
	out := withHomeAssistant(apps, on, save, remove)
	if len(out) != 2 || out[1].ID != haAppID || out[1].Core != "ha" || out[1].LocalURL != on.URL || saved[haAppID].ID == "" {
		t.Fatalf("enable: %+v", out)
	}
	// Address changed: saved row follows it.
	on.URL = "https://ha.example.com"
	out = withHomeAssistant([]db.App{apps[0], saved[haAppID]}, on, save, remove)
	if out[1].LocalURL != on.URL || saved[haAppID].LocalURL != on.URL {
		t.Fatalf("url: %+v", out[1])
	}
	// Turned off: removed from the list and the database.
	out = withHomeAssistant([]db.App{apps[0], saved[haAppID]}, serverconf.HomeAssistant{URL: on.URL}, save, remove)
	if len(out) != 1 || removed != haAppID {
		t.Fatalf("disable: %+v %q", out, removed)
	}
}

func TestDueBackup(t *testing.T) {
	now := time.Date(2026, 12, 7, 10, 0, 0, 0, time.UTC)
	on := serverconf.Config{OmniDriveSSOCode: "hos_x", OmniDriveBackup: serverconf.OmniDriveBackup{Folder: "/Backups", Auto: true}}
	ms := func(d time.Duration) int64 { return now.Add(-d).UnixMilli() }
	cases := []struct {
		name string
		c    serverconf.Config
		last backupResult
		want bool
	}{
		{"never backed up", on, backupResult{}, true},
		{"auto off", serverconf.Config{OmniDriveSSOCode: "hos_x", OmniDriveBackup: serverconf.OmniDriveBackup{Folder: "/B"}}, backupResult{}, false},
		{"no code", serverconf.Config{OmniDriveBackup: on.OmniDriveBackup}, backupResult{}, false},
		{"done 2h ago", on, backupResult{At: ms(2 * time.Hour), OK: true, LastOK: ms(2 * time.Hour)}, false},
		{"done 25h ago", on, backupResult{At: ms(25 * time.Hour), OK: true, LastOK: ms(25 * time.Hour)}, true},
		{"failed 10 min ago", on, backupResult{At: ms(10 * time.Minute), LastOK: ms(30 * time.Hour)}, false},
		{"failed 2h ago", on, backupResult{At: ms(2 * time.Hour), LastOK: ms(30 * time.Hour)}, true},
	}
	for _, c := range cases {
		if got := dueBackup(c.c, c.last, now); got != c.want {
			t.Errorf("%s: got %v", c.name, got)
		}
	}
}
