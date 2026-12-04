package main

import (
	"context"
	"net/http"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/homeassistant"
	"github.com/boystyle2010/home-os/internal/serverconf"
)

// haAppID is the home-screen app of the Home Assistant integration (Settings → Home Assistant).
const haAppID = "hos-homeassistant"

// withHomeAssistant adds the Home Assistant core app while the integration is on (it can't be
// removed then: a deleted row comes back) and takes it away when it is turned off. The row is
// saved so the icon keeps its place on the home screen.
func withHomeAssistant(apps []db.App, ha serverconf.HomeAssistant, save func(db.App) error, remove func(string) error) []db.App {
	idx := -1
	for i := range apps {
		if apps[i].ID == haAppID {
			idx = i
			break
		}
	}
	if !ha.Enabled || ha.URL == "" {
		if idx < 0 {
			return apps
		}
		_ = remove(haAppID)
		return append(apps[:idx:idx], apps[idx+1:]...)
	}
	if idx < 0 {
		app := db.App{ID: haAppID, Name: "Home Assistant", Icon: "hos:home-assistant", LocalURL: ha.URL, OpenMode: "core", TileSize: "1x1", SortOrder: len(apps)}
		_ = save(app)
		apps = append(apps, app)
		idx = len(apps) - 1
	}
	a := &apps[idx]
	if a.LocalURL != ha.URL || a.Name != "Home Assistant" || a.OpenMode != "core" {
		a.LocalURL, a.Name, a.OpenMode = ha.URL, "Home Assistant", "core"
		_ = save(*a)
	}
	if strings.TrimSpace(a.Icon) == "" {
		a.Icon = "hos:home-assistant"
	}
	a.TunnelURL = ""
	a.Core = "ha"
	a.ManagedBy = "core"
	return apps
}

// registerHomeAssistant adds GET /api/homeassistant/check?url= (url empty = the saved address).
func registerHomeAssistant(mux *http.ServeMux, protect protector, conf func() serverconf.HomeAssistant) {
	mux.HandleFunc("GET /api/homeassistant/check", protect(func(w http.ResponseWriter, r *http.Request) {
		target := strings.TrimSpace(r.URL.Query().Get("url"))
		if target == "" {
			target = conf().URL
		}
		if target == "" {
			writeError(w, http.StatusBadRequest, "no Home Assistant address set")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, homeassistant.Check(ctx, target))
	}))
}
