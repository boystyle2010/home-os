package docker

import (
	"net"
	"net/url"
	"strconv"
	"strings"
)

// FindContainer locates the container behind a pinned app. Containers get a new
// ID whenever they are recreated (updates, compose changes), so fall back to the
// container name and then to the display name.
func FindContainer(containers []ContainerInfo, containerID, appName string) *ContainerInfo {
	if containerID != "" {
		for i := range containers {
			if containers[i].ID == containerID {
				return &containers[i]
			}
		}
	}
	name := strings.TrimSpace(appName)
	if name == "" {
		return nil
	}
	for i := range containers {
		if strings.EqualFold(containers[i].RawName, name) {
			return &containers[i]
		}
	}
	for i := range containers {
		if strings.EqualFold(containers[i].Name, name) {
			return &containers[i]
		}
	}
	return nil
}

// RefreshedURL returns the URL a pinned app should use now. A stored URL that was
// generated from an older HOMEOS_LAN_IP (same published port, different host) is
// replaced by the container's current URL. URLs the user customised (another
// port, a path or a hostname instead of an IP) are kept.
func RefreshedURL(stored string, c ContainerInfo) (string, bool) {
	current := strings.TrimSpace(c.LocalURL)
	stored = strings.TrimSpace(stored)
	if current == "" || stored == current {
		return stored, false
	}
	if stored == "" {
		return current, true
	}
	su, err := url.Parse(stored)
	if err != nil || su.Host == "" {
		return current, true
	}
	if c.PublicPort == 0 || su.Port() != strconv.Itoa(c.PublicPort) {
		return stored, false
	}
	if su.Path != "" && su.Path != "/" {
		return stored, false
	}
	// Only addresses that look auto-generated (an IP or localhost) are replaced;
	// hostnames such as nas.local were typed by the user.
	if h := su.Hostname(); h != "localhost" && net.ParseIP(h) == nil {
		return stored, false
	}
	return current, true
}
