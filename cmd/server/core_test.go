package main

import (
	"testing"

	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/docker"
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
	if coreName("apps") != "App Manager" || coreName("files") != "Files" || coreName("") != "" {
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
