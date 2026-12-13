package icons

import "testing"

func TestBuiltin(t *testing.T) {
	cases := map[string][]string{
		"hos:omnidrive":      {"omnidrive-pro", "ghcr.io/boystyle2010/omnidrive-pro:latest"},
		"hos:backup-manager": {"casaos-backup-manager", "backup-manager", "ghcr.io/boystyle2010/backup-manager:latest"},
		"hos:appmanager":     {"AppManager Pro", "ghcr.io/boystyle2010/app-manager-pro:1.2"},
		"hos:zwave-js-ui":    {"zwave-js-ui", "zwavejs/zwave-js-ui:9"},
		"hos:home-assistant": {"homeassistant", "ghcr.io/home-assistant/home-assistant:stable"},
		"":                   {"jellyfin", "linuxserver/nextcloud"},
	}
	for want, names := range cases {
		for _, n := range names {
			if got := Builtin(n); got != want {
				t.Errorf("Builtin(%q) = %q, want %q", n, got, want)
			}
		}
	}
	if got := Builtin("", "my-box", "omnidrive"); got != "hos:omnidrive" {
		t.Errorf("later candidate not used: %q", got)
	}
}
