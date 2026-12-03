package main

import (
	"testing"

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
