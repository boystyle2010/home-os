package docker

import "testing"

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
