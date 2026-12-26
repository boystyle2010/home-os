package docker

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestLabelURLs(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`[
			{"Id":"evil","Names":["/evil"],"Ports":[{"PublicPort":81,"Type":"tcp"}],"Labels":{"homeos.enable":"true","homeos.url.local":"javascript:alert(1)","homeos.url.tunnel":"data:text/html,x"}},
			{"Id":"good","Names":["/good"],"Labels":{"homeos.url.local":"http://nas:82/x","homeos.url.tunnel":"https://a.example"}}]`))
	}))
	defer srv.Close()
	list, err := NewClient("tcp://"+strings.TrimPrefix(srv.URL, "http://"), "192.0.2.1").ListContainers(context.Background())
	if err != nil || len(list) != 2 {
		t.Fatalf("%v %v", list, err)
	}
	if e := list[0]; e.LocalURL != "http://192.0.2.1:81" || e.TunnelURL != "" {
		t.Errorf("bad labels: %q %q", e.LocalURL, e.TunnelURL)
	}
	if g := list[1]; g.LocalURL != "http://nas:82/x" || g.TunnelURL != "https://a.example" {
		t.Errorf("good labels: %q %q", g.LocalURL, g.TunnelURL)
	}
}

func TestIsHomeOSImage(t *testing.T) {
	cases := map[string]bool{
		"ghcr.io/boystyle2010/home-os:latest": true,
		"ghcr.io/boystyle2010/home-os":        true,
		"home-os:0.5.0":                       true,
		"localhost:5000/home-os":              true,
		"ghcr.io/boystyle2010/home-os-extra":  false,
		"linuxserver/jellyfin:latest":         false,
	}
	for image, want := range cases {
		if got := isHomeOSImage(image); got != want {
			t.Errorf("isHomeOSImage(%q) = %v, want %v", image, got, want)
		}
	}
}

func TestRefreshedURL(t *testing.T) {
	c := ContainerInfo{LocalURL: "http://192.168.68.101:8098", PublicPort: 8098}
	cases := []struct {
		stored, want string
		changed      bool
	}{
		{"http://192.168.1.101:8098", "http://192.168.68.101:8098", true},
		{"http://127.0.0.1:8098", "http://192.168.68.101:8098", true},
		{"", "http://192.168.68.101:8098", true},
		{"http://192.168.68.101:8098", "http://192.168.68.101:8098", false},
		{"http://192.168.1.101:9000", "http://192.168.1.101:9000", false},             // custom port
		{"http://192.168.1.101:8098/admin", "http://192.168.1.101:8098/admin", false}, // custom path
		{"http://nas.local:8098", "http://nas.local:8098", false},                     // custom hostname
	}
	for _, tc := range cases {
		got, changed := RefreshedURL(tc.stored, c)
		if got != tc.want || changed != tc.changed {
			t.Errorf("RefreshedURL(%q) = %q,%v want %q,%v", tc.stored, got, changed, tc.want, tc.changed)
		}
	}
}

func TestFindContainer(t *testing.T) {
	cs := []ContainerInfo{{ID: "new123", RawName: "appmanager-pro", Name: "Appmanager Pro"}}
	if FindContainer(cs, "old999", "Appmanager Pro") == nil {
		t.Fatal("should match recreated container by display name")
	}
	if FindContainer(cs, "old999", "appmanager-pro") == nil {
		t.Fatal("should match by container name")
	}
	if FindContainer(cs, "old999", "Other") != nil {
		t.Fatal("unexpected match")
	}
}
