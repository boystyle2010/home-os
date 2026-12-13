package icons

import "strings"

// Home OS ships its own icons for a few apps (served by the web app from
// /icons/apps/<id>.webp (drawn as .svg) and stored as "hos:<id>"): the Home OS family apps and
// a couple of common smart-home apps. They win over the dashboard-icons guess.
var builtinRules = []struct {
	match []string // any normalised substring
	id    string
}{
	{[]string{"omnidrive"}, "omnidrive"},
	{[]string{"ubuntuupdate"}, "ubuntu-update"},
	{[]string{"backupmanager", "casaosbackup"}, "backup-manager"},
	{[]string{"appmanager"}, "appmanager"},
	{[]string{"zwavejs"}, "zwave-js-ui"},
	{[]string{"homeassistant"}, "home-assistant"},
}

// BuiltinIDs lists the bundled icon ids.
func BuiltinIDs() []string {
	out := make([]string, 0, len(builtinRules))
	for _, r := range builtinRules {
		out = append(out, r.id)
	}
	return out
}

// Builtin returns "hos:<id>" when a container name or image is one of the apps
// Home OS has its own icon for, else "".
func Builtin(candidates ...string) string {
	for _, c := range candidates {
		n := normalise(c)
		if n == "" {
			continue
		}
		for _, r := range builtinRules {
			for _, m := range r.match {
				if strings.Contains(n, m) {
					return "hos:" + r.id
				}
			}
		}
	}
	return ""
}

func normalise(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(s) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}
