package main

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/harelay"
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

// registerHomeAssistant adds GET /api/homeassistant/check?url= (url empty = the saved address)
// and GET /api/homeassistant/ticket (one-time ticket for the relay; back=1 adds the way back
// to this Home OS page after a top-level visit through Cloudflare Access).
func registerHomeAssistant(mux *http.ServeMux, admin protector, conf func() serverconf.HomeAssistant, relay *harelay.Relay, relayPort string) {
	mux.HandleFunc("GET /api/homeassistant/ticket", admin(func(w http.ResponseWriter, r *http.Request) {
		h := conf()
		if !h.Enabled || !h.Relay() {
			writeError(w, http.StatusConflict, "Home Assistant is not opened through Home OS")
			return
		}
		if relayPort == "" {
			writeError(w, http.StatusConflict, "the Home Assistant relay is turned off (HOMEOS_HA_PORT)")
			return
		}
		back := ""
		if r.URL.Query().Get("back") == "1" {
			back = homeOSURL(r) + "/?open=" + haAppID
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]any{
			"ticket": relay.SignTicket(auth.UserID(r), auth.SessionID(r), back), "enter": harelay.PathPrefix + "enter", "port": relayPort,
		})
	}))
	mux.HandleFunc("GET /api/homeassistant/logins", admin(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, map[string]any{"logins": relay.Logins(auth.UserID(r))})
	}))
	mux.HandleFunc("POST /api/homeassistant/logins/forget", admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Address string `json:"address"`
		}
		_ = json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&in)
		if in.Address == "" {
			relay.ForgetLogins()
		} else if !relay.ForgetLogin(auth.UserID(r), in.Address) {
			writeError(w, http.StatusNotFound, "no sign-in remembered for this address")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"logins": relay.Logins(auth.UserID(r))})
	}))
	mux.HandleFunc("GET /api/homeassistant/check", admin(func(w http.ResponseWriter, r *http.Request) {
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

// homeOSURL is the origin this request reached Home OS on (Cloudflare Tunnel sends
// X-Forwarded-Proto https). Built by the server, so a ticket's way back can only lead here.
func homeOSURL(r *http.Request) string {
	scheme := "http"
	if r.TLS != nil || strings.EqualFold(r.Header.Get("X-Forwarded-Proto"), "https") {
		scheme = "https"
	}
	host := r.Host
	if host == "" || strings.ContainsAny(host, "/\\@ \r\n") {
		host = "localhost"
	}
	return scheme + "://" + host
}
