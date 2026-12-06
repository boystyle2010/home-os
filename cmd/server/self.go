package main

import (
	"context"
	"os"
	"strings"
	"sync"

	"github.com/boystyle2010/home-os/internal/docker"
)

var (
	selfMu   sync.Mutex
	selfName string
)

// selfContainer finds the name of the container Home OS runs in: HOMEOS_CONTAINER when set,
// otherwise the container whose id starts with the hostname (Docker's default hostname) or
// whose name is the hostname. "" when Home OS does not run in a container Docker shows.
func selfContainer(ctx context.Context, dc *docker.Client) string {
	if v := strings.TrimSpace(os.Getenv("HOMEOS_CONTAINER")); v != "" {
		return v
	}
	selfMu.Lock()
	defer selfMu.Unlock()
	if selfName != "" {
		return selfName
	}
	host, _ := os.Hostname()
	if host == "" || dc == nil || !dc.Available() {
		return ""
	}
	list, err := dc.ListContainers(ctx)
	if err != nil {
		return ""
	}
	for _, c := range list {
		if c.RawName == host || (len(host) >= 12 && strings.HasPrefix(c.ID, host)) {
			selfName = c.RawName
			return selfName
		}
	}
	return ""
}
