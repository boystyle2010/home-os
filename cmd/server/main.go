package main

import (
	"context"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata" // world clocks work in minimal images without zoneinfo

	"github.com/boystyle2010/home-os/internal/appmanager"
	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/config"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/docker"
	"github.com/boystyle2010/home-os/internal/harelay"
	"github.com/boystyle2010/home-os/internal/icons"
	"github.com/boystyle2010/home-os/internal/monitor"
	"github.com/boystyle2010/home-os/internal/network"
	"github.com/boystyle2010/home-os/internal/omnidrive"
	"github.com/boystyle2010/home-os/internal/proxy"
	"github.com/boystyle2010/home-os/internal/serverconf"
	"github.com/boystyle2010/home-os/internal/system"
	"github.com/boystyle2010/home-os/internal/weather"
	"github.com/boystyle2010/home-os/internal/webpush"
	"github.com/boystyle2010/home-os/internal/wol"
	"github.com/boystyle2010/home-os/web"
)

func main() {
	cfg := config.Load()

	database, err := db.Init(cfg.DataDir)
	if err != nil {
		log.Fatalf("database init failed: %v", err)
	}
	defer database.Close()

	cfAccess := auth.NewCFAccess(cfg.CFAccessTeam, cfg.CFAccessAUD)
	if cfAccess != nil {
		aud := "any application (set HOMEOS_CF_ACCESS_AUD to restrict)"
		if cfAccess.HasAudience() {
			aud = "one application (AUD set)"
		}
		log.Printf("Cloudflare Access sign-in enabled for %s, %s", cfAccess.TeamDomain(), aud)
	}
	authMgr, err := auth.NewManager(database, cfAccess, cfg.DataDir)
	if err != nil {
		log.Fatalf("auth init failed: %v", err)
	}

	serverConf, err := serverconf.Load(database)
	var haRelay *harelay.Relay // set below; settings changes reach it at request time
	if err != nil {
		log.Fatalf("server config: %v", err)
	}
	if err := serverConf.UseBox(authMgr); err != nil {
		log.Fatalf("server config secrets: %v", err)
	}
	haSecret, haRewritten, err := loadRelaySecret(database, authMgr)
	if err != nil {
		log.Fatalf("ha relay secret: %v", err)
	}
	if authMgr.SecretsRewritten() || serverConf.RewroteSecrets() || haRewritten {
		if err := db.Scrub(database); err != nil {
			log.Printf("scrub sealed secrets: %v", err)
		}
	}
	// LAN IP: the value saved in Settings wins over HOMEOS_LAN_IP.
	lanIPSource := func() (string, string) {
		if ip := serverConf.Get().LanIP; ip != "" {
			return ip, "settings"
		}
		if os.Getenv("HOMEOS_LAN_IP") != "" {
			return cfg.LanIP, "env"
		}
		return cfg.LanIP, "default"
	}
	effectiveLanIP, _ := lanIPSource()
	dockerClient := docker.NewClient(cfg.DockerSocket, effectiveLanIP)
	iconStore, err := icons.NewStore(cfg.DataDir, os.Getenv("HOMEOS_ICON_CDN"))
	if err != nil {
		log.Fatalf("icon store init failed: %v", err)
	}
	go func() {
		ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
		defer cancel()
		if err := iconStore.EnsureCatalog(ctx); err != nil {
			log.Printf("icon catalogue: %v (real app icons stay unavailable until it can be downloaded)", err)
		}
	}()
	// autoIcon swaps the guessed glyph for a real logo when the catalogue knows the app.
	autoIcon := func(c *docker.ContainerInfo) {
		if c.Labels["homeos.icon"] != "" {
			return
		}
		if b := icons.Builtin(c.RawName, c.Image, c.Name); b != "" {
			c.Icon = b // Home OS's own icon for its family / common smart-home apps
			return
		}
		if slug := iconStore.Guess(c.RawName, c.Image, c.Name); slug != "" {
			c.Icon = "di:" + slug
		}
	}
	amClient := appmanager.New()
	odClient := omnidrive.New()
	netDetector := network.NewDetector()
	sysCollector := system.NewCollector()
	netMeter := system.NewNetMeter()
	containerStats := docker.NewStatsCollector(dockerClient)
	proxyHandler := proxy.NewHandler(func(appID string) (string, error) {
		app, err := db.GetApp(database, appID)
		if err != nil {
			return "", err
		}
		if app != nil {
			return app.LocalURL, nil
		}
		// Apps auto-enabled through `homeos.enable=true` labels are not stored in SQLite.
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		containers, err := dockerClient.ListContainers(ctx)
		if err != nil {
			return "", err
		}
		for _, c := range containers {
			if c.ID == appID {
				return c.LocalURL, nil
			}
		}
		return "", nil
	})

	mux := http.NewServeMux()

	// 1. Public Health & Auth Endpoints
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		body := map[string]any{"status": "ok"}
		if authMgr.Status(r).Authenticated {
			body["version"] = config.Version
			body["commit"] = config.Commit
			body["builtAt"] = config.BuildDate
			body["dockerAvailable"] = dockerClient.Available()
			body["lanIp"] = dockerClient.LanIP()
			body["lanIpConfigured"] = os.Getenv("HOMEOS_LAN_IP") != "" || serverConf.Get().LanIP != ""
			body["lanIpSource"] = func() string { _, src := lanIPSource(); return src }()
			body["time"] = time.Now().Format(time.RFC3339)
		}
		writeJSON(w, http.StatusOK, body)
	})

	// Accounts: sign in, first-account setup, PIN unlock, 2FA, SSO, user management.
	authMgr.Register(mux)

	// 2. Smart Network Detection
	mux.HandleFunc("GET /api/network", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, netDetector.Detect(r))
	}))

	mux.HandleFunc("GET /api/system", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, sysCollector.Read())
	}))
	// Widgets: per-container CPU / RAM, network throughput, uptime.
	mux.HandleFunc("GET /api/containers/stats", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		if !dockerClient.Available() {
			writeJSON(w, http.StatusOK, map[string]any{"available": false, "containers": []any{}})
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		res, err := containerStats.Collect(ctx)
		if err != nil {
			writeJSON(w, http.StatusBadGateway, map[string]any{"error": err.Error()})
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"available": true, "at": res.At, "containers": res.Containers, "stopped": res.Stopped, "total": res.Total})
	}))
	mux.HandleFunc("GET /api/system/network", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, netMeter.Read())
	}))
	// Home OS's own container (so Settings → About can ask AppManager to update it).
	mux.HandleFunc("GET /api/system/self", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 8*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, map[string]any{"container": selfContainer(ctx, dockerClient)})
	}))
	mux.HandleFunc("GET /api/system/about", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, system.ReadAbout())
	}))
	mux.HandleFunc("GET /api/system/uptime", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, system.ReadUptime())
	}))
	// 2b. Server-side configuration (LAN IP, notifications, Wake-on-LAN, AppManager)
	mux.HandleFunc("GET /api/server/config", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{
			"config":   serverConf.Get().Public(),
			"envLanIp": os.Getenv("HOMEOS_LAN_IP"),
		})
	}))
	mux.HandleFunc("PUT /api/server/config", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			serverconf.Config
			ClearAppManagerToken  bool `json:"clearAppManagerToken"`
			ClearOmniDriveToken   bool `json:"clearOmniDriveToken"`
			ClearAppManagerSSO    bool `json:"clearAppManagerSsoCode"`
			ClearOmniDriveSSO     bool `json:"clearOmniDriveSsoCode"`
			ClearUbuntuUpdateSSO  bool `json:"clearUbuntuUpdateSsoCode"`
			ClearBackupManagerSSO bool `json:"clearBackupManagerSsoCode"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
		if err := json.NewDecoder(r.Body).Decode(&in); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		body := in.Config
		// The browser never gets the token back: an empty field keeps the saved one.
		if in.ClearAppManagerToken {
			body.AppManagerToken = ""
		} else if body.AppManagerToken == "" {
			body.AppManagerToken = serverConf.Get().AppManagerToken
		}
		if in.ClearAppManagerSSO {
			body.AppManagerSSOCode = ""
		} else if body.AppManagerSSOCode == "" {
			body.AppManagerSSOCode = serverConf.Get().AppManagerSSOCode
		}
		if in.ClearOmniDriveSSO {
			body.OmniDriveSSOCode = ""
		} else if body.OmniDriveSSOCode == "" {
			body.OmniDriveSSOCode = serverConf.Get().OmniDriveSSOCode
		}
		if in.ClearUbuntuUpdateSSO {
			body.UbuntuUpdateSSOCode = ""
		} else if body.UbuntuUpdateSSOCode == "" {
			body.UbuntuUpdateSSOCode = serverConf.Get().UbuntuUpdateSSOCode
		}
		if in.ClearBackupManagerSSO {
			body.BackupManagerSSOCode = ""
		} else if body.BackupManagerSSOCode == "" {
			body.BackupManagerSSOCode = serverConf.Get().BackupManagerSSOCode
		}
		if in.ClearOmniDriveToken {
			body.OmniDriveToken = ""
		} else if body.OmniDriveToken == "" {
			body.OmniDriveToken = serverConf.Get().OmniDriveToken
		}
		if body.Notify.DeviceKey == "" {
			body.Notify.DeviceKey = serverConf.Get().Notify.DeviceKey
		}
		saved, err := serverConf.Save(body)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		ip, _ := lanIPSource()
		dockerClient.SetLanIP(ip)
		amClient.Invalidate()
		odClient.Invalidate()
		if h := saved.HomeAssistant; haRelay != nil && (!h.Enabled || !h.Relay() || !h.RelayRemember) {
			haRelay.ForgetLogins() // "remember sign-in" off: drop the saved Home Assistant login
		}
		writeJSON(w, http.StatusOK, map[string]any{"config": saved.Public(), "envLanIp": os.Getenv("HOMEOS_LAN_IP")})
	}))

	// 3. Apps CRUD & Reorder
	// buildApps returns the home-screen apps: pinned apps synced with their live
	// containers (state, recreated IDs, LAN IP, auto icons) plus label-enabled ones.
	buildApps := func(ctx context.Context) ([]db.App, error) {

		savedApps, err := db.ListApps(database)
		if err != nil {
			return nil, err
		}

		containers, _ := dockerClient.ListContainers(ctx)
		guessedGlyph := make(map[string]string, len(containers))
		for i := range containers {
			guessedGlyph[containers[i].ID] = containers[i].Icon
			autoIcon(&containers[i])
		}

		existingIDs := make(map[string]bool, len(savedApps))
		// Containers that a pinned app still points at by ID: never hand them to another app.
		claimed := make(map[string]bool, len(savedApps))
		for _, a := range savedApps {
			if a.ContainerID != "" {
				claimed[a.ContainerID] = true
			}
		}
		for i := range savedApps {
			app := &savedApps[i]
			existingIDs[app.ID] = true
			if app.ContainerID == "" {
				// A link pinned by hand to AppManager / OmniDrive still makes it the core app
				// (instead of a second, automatic icon next to it).
				if c := findMovedContainer(containers, *app, claimed); c != nil && coreOf(*c) != "" && app.OpenMode != "builtin" {
					app.ContainerID = c.ID
					if err := db.UpsertApp(database, *app); err != nil {
						log.Printf("link core app %s: %v", app.ID, err)
					}
				} else {
					continue
				}
			}
			c := docker.FindContainer(containers, app.ContainerID, app.Name)
			if c == nil {
				// Recreated container (new ID, e.g. after an update) of an app that was renamed.
				c = findMovedContainer(containers, *app, claimed)
			}
			if c == nil {
				continue
			}
			claimed[c.ID] = true
			existingIDs[c.ID] = true
			app.State = c.State
			app.Container = c.RawName
			app.Core = coreOf(*c)
			if n := coreName(app.Core); n != "" {
				app.Name = n
			}
			changed := false
			if c.ID != app.ContainerID {
				app.ContainerID = c.ID // container was recreated (e.g. updated)
				changed = true
			}
			// Upgrade a still-default glyph to the app's real logo, and an
			// auto-picked library logo to Home OS's own icon for that app.
			autoDI := strings.HasPrefix(app.Icon, "di:") && app.Icon == "di:"+iconStore.Guess(c.RawName, c.Image, c.Name)
			if (strings.HasPrefix(c.Icon, "di:") || strings.HasPrefix(c.Icon, "hos:")) && app.Icon != c.Icon &&
				(app.Icon == guessedGlyph[c.ID] || (strings.HasPrefix(c.Icon, "hos:") && autoDI)) {
				app.Icon = c.Icon
				changed = true
			}
			if next, ok := docker.RefreshedURL(app.LocalURL, *c); ok {
				app.LocalURL = next // HOMEOS_LAN_IP changed since the app was pinned
				changed = true
			}
			if changed {
				if err := db.UpsertApp(database, *app); err != nil {
					log.Printf("sync app %s: %v", app.ID, err)
				}
			}
		}

		for _, c := range containers {
			// AppManager Pro is a core app: always on the home screen.
			if !c.AutoEnabled && !existingIDs[c.ID] && coreOf(c) != "" && !c.Hidden && c.LocalURL != "" {
				savedApps = append(savedApps, db.App{
					ID: c.ID, Name: coreName(coreOf(c)), ContainerID: c.ID, GroupName: c.GroupName, Icon: c.Icon,
					LocalURL: c.LocalURL, TunnelURL: c.TunnelURL, OpenMode: "proxy", TileSize: "1x1",
					State: c.State, ManagedBy: "core", Container: c.RawName, Core: coreOf(c),
				})
				existingIDs[c.ID] = true
				continue
			}
			if c.AutoEnabled && !existingIDs[c.ID] {
				savedApps = append(savedApps, db.App{
					ID:          c.ID,
					Name:        c.Name,
					ContainerID: c.ID,
					GroupName:   c.GroupName,
					Icon:        c.Icon,
					LocalURL:    c.LocalURL,
					TunnelURL:   c.TunnelURL,
					OpenMode:    c.OpenMode,
					TileSize:    "1x1",
					State:       c.State,
					ManagedBy:   "docker-label",
					Container:   c.RawName,
					Core:        coreOf(c),
				})
			}
		}

		savedApps = withHomeAssistant(savedApps, serverConf.Get().HomeAssistant,
			func(a db.App) error { return db.UpsertApp(database, a) },
			func(id string) error { return db.DeleteApp(database, id) })
		return savedApps, nil
	}

	// Background health checks, metric history and notifications.
	mon := monitor.New(
		func(ctx context.Context) []monitor.Target {
			ctx, cancel := context.WithTimeout(ctx, 10*time.Second)
			defer cancel()
			apps, err := buildApps(ctx)
			if err != nil {
				return nil
			}
			out := make([]monitor.Target, 0, len(apps))
			for _, a := range apps {
				out = append(out, monitor.Target{ID: a.ID, Name: a.Name, URL: a.LocalURL, State: a.State, ContainerID: a.ContainerID})
			}
			return out
		},
		sysCollector.Read,
		func() serverconf.Notify { return serverConf.Get().Notify },
	)
	go mon.Run(context.Background())
	push := webpush.New(database)
	registerWebPush(mux, authMgr, database, push)
	notifyConf := func() serverconf.Notify { return serverConf.Get().Notify }
	// a Clock timer that ends tags "timer" (a new one replaces the old notification); tapping opens the Clock
	go watchTimers(context.Background(), database, withWebPush(push, notifyConf,
		func(n serverconf.Notify) bool { return n.Timers }, "timer", "/?show=clock", mon.Alarm))
	go watchReminders(context.Background(), database, withWebPush(push, notifyConf,
		func(n serverconf.Notify) bool { return n.Events }, "", "/?show=calendar", mon.Remind))

	mux.HandleFunc("GET /api/apps/health", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, mon.Statuses())
	}))
	mux.HandleFunc("GET /api/system/history", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		hours := 24
		if h, err := strconv.Atoi(r.URL.Query().Get("hours")); err == nil && h > 0 && h <= 24 {
			hours = h
		}
		writeJSON(w, http.StatusOK, mon.History(time.Now().Add(-time.Duration(hours)*time.Hour).Unix()))
	}))
	mux.HandleFunc("POST /api/notify/test", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var n serverconf.Notify
		r.Body = http.MaxBytesReader(w, r.Body, 16<<10)
		if err := json.NewDecoder(r.Body).Decode(&n); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		saved := serverConf.Get().Notify
		if n.DeviceKey == "" {
			n.DeviceKey = saved.DeviceKey
		}
		if n.BarkServer == "" {
			n.BarkServer = saved.BarkServer
		}
		if err := mon.SendTest(n); err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
	}))
	mux.HandleFunc("POST /api/wol/{id}", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		for _, d := range serverConf.Get().WakeDevices {
			if d.ID == r.PathValue("id") {
				if err := wol.Wake(d.MAC, d.Broadcast); err != nil {
					writeError(w, http.StatusBadGateway, err.Error())
					return
				}
				writeJSON(w, http.StatusOK, map[string]string{"status": "sent"})
				return
			}
		}
		writeError(w, http.StatusNotFound, "device not found")
	}))

	mux.HandleFunc("GET /api/apps", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		apps, err := buildApps(r.Context())
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, apps)
	}))

	mux.HandleFunc("POST /api/apps", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var app db.App
		r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
		if err := json.NewDecoder(r.Body).Decode(&app); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json payload")
			return
		}
		if strings.TrimSpace(app.ID) == "" || strings.TrimSpace(app.Name) == "" {
			writeError(w, http.StatusBadRequest, "id and name are required")
			return
		}
		if err := db.UpsertApp(database, app); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusCreated, app)
	}))

	mux.HandleFunc("PUT /api/apps/reorder", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			IDs []string `json:"ids"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json payload")
			return
		}
		// Apps shown automatically (docker label, core apps) are not in the database yet, so
		// ReorderApps alone would skip them and they would jump back to the end on reload:
		// save them first, at their new position.
		if saved, err := db.ListApps(database); err == nil {
			known := make(map[string]bool, len(saved))
			for _, a := range saved {
				known[a.ID] = true
			}
			pos := make(map[string]int, len(payload.IDs))
			missing := false
			for i, id := range payload.IDs {
				pos[id] = i
				if !known[id] {
					missing = true
				}
			}
			if missing {
				if built, err := buildApps(r.Context()); err == nil {
					for _, a := range built {
						if i, ok := pos[a.ID]; ok && !known[a.ID] {
							a.SortOrder = i
							if err := db.UpsertApp(database, a); err != nil {
								log.Printf("reorder: save app %s: %v", a.ID, err)
							}
						}
					}
				}
			}
		}
		if err := db.ReorderApps(database, payload.IDs); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}))

	mux.HandleFunc("PUT /api/apps/{id}", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var app db.App
		r.Body = http.MaxBytesReader(w, r.Body, 256<<10)
		if err := json.NewDecoder(r.Body).Decode(&app); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json payload")
			return
		}
		app.ID = r.PathValue("id")
		// The client's sortOrder may be stale (e.g. after a drag-and-drop);
		// position is only changed through /api/apps/reorder.
		if existing, err := db.GetApp(database, app.ID); err == nil && existing != nil {
			app.SortOrder = existing.SortOrder
		} else if apps, err := db.ListApps(database); err == nil {
			app.SortOrder = len(apps) // label-enabled app saved for the first time: append
		}
		if err := db.UpsertApp(database, app); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, app)
	}))

	mux.HandleFunc("DELETE /api/apps/{id}", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		if err := db.DeleteApp(database, r.PathValue("id")); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))

	// 3a. AppManager Pro (core app): update badges, updates widget, container actions.
	registerAppManager(mux, authMgr.Protect, authMgr.Admin, amClient, func(ctx context.Context) string {
		if u := serverConf.Get().AppManagerURL; u != "" {
			return u
		}
		apps, _ := buildApps(ctx)
		for _, a := range apps {
			if a.Core == "apps" && a.LocalURL != "" {
				return strings.TrimRight(a.LocalURL, "/")
			}
		}
		return ""
	}, func() string { return serverConf.Get().AppManagerToken })

	// Opens AppManager (core app) through the proxy, signed in with a one-time ticket when
	// the AppManager link code is set; the ticket only ever goes to the core AppManager app.
	mux.HandleFunc("GET /api/appmanager/sso", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("app")
		apps, _ := buildApps(r.Context())
		found := false
		for _, a := range apps {
			if a.ID == id && a.Core == "apps" {
				found = true
				break
			}
		}
		if !found {
			writeError(w, http.StatusNotFound, "AppManager is not on this Home OS")
			return
		}
		next := appmanager.SafeNext(r.URL.Query().Get("next"))
		target := "/proxy/" + url.PathEscape(id) + next
		if code := serverConf.Get().AppManagerSSOCode; code != "" {
			q := url.Values{"ticket": {appmanager.SignTicket(code, "homeos", time.Now())}, "next": {next}}
			target = "/proxy/" + url.PathEscape(id) + "/api/auth/homeos?" + q.Encode()
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		http.Redirect(w, r, target, http.StatusFound)
	}))

	// Opens OmniDrive Pro (core Files app) through the proxy, signed in with a one-time ticket
	// when the OmniDrive sign-in code is set (same ticket format as AppManager); the ticket only
	// ever goes to the core Files app.
	mux.HandleFunc("GET /api/omnidrive/sso", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		id := r.URL.Query().Get("app")
		apps, _ := buildApps(r.Context())
		found := false
		for _, a := range apps {
			if a.ID == id && a.Core == "files" {
				found = true
				break
			}
		}
		if !found {
			writeError(w, http.StatusNotFound, "OmniDrive is not on this Home OS")
			return
		}
		next := omnidrive.SafeNext(r.URL.Query().Get("next"))
		target := "/proxy/" + url.PathEscape(id) + next
		if code := serverConf.Get().OmniDriveSSOCode; code != "" {
			q := url.Values{"ticket": {appmanager.SignTicket(code, "homeos", time.Now())}, "next": {next}}
			target = "/proxy/" + url.PathEscape(id) + "/__wpro_api/homeos_sso?" + q.Encode()
		}
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Referrer-Policy", "no-referrer")
		http.Redirect(w, r, target, http.StatusFound)
	}))

	// Opens Ubuntu Update (core "system") or Backup Manager Pro (core "backup") through the proxy,
	// signed in with a one-time ticket when the app's sign-in code is set (same ticket format as
	// AppManager); a ticket only ever goes to the core app it was made for.
	coreSSO := func(core, missing string, code func() string) http.HandlerFunc {
		return authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
			id := r.URL.Query().Get("app")
			apps, _ := buildApps(r.Context())
			found := false
			for _, a := range apps {
				if a.ID == id && a.Core == core {
					found = true
					break
				}
			}
			if !found {
				writeError(w, http.StatusNotFound, missing)
				return
			}
			next := appmanager.SafeNext(r.URL.Query().Get("next"))
			target := "/proxy/" + url.PathEscape(id) + next
			if c := code(); c != "" {
				q := url.Values{"ticket": {appmanager.SignTicket(c, "homeos", time.Now())}, "next": {next}}
				target = "/proxy/" + url.PathEscape(id) + "/api/auth/homeos?" + q.Encode()
			}
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("Referrer-Policy", "no-referrer")
			http.Redirect(w, r, target, http.StatusFound)
		})
	}
	mux.HandleFunc("GET /api/ubuntuupdate/sso", coreSSO("system", "Ubuntu Update is not on this Home OS",
		func() string { return serverConf.Get().UbuntuUpdateSSOCode }))
	mux.HandleFunc("GET /api/backupmanager/sso", coreSSO("backup", "Backup Manager is not on this Home OS",
		func() string { return serverConf.Get().BackupManagerSSOCode }))

	// Home Assistant relay (own port): forwards to Home Assistant's LAN address for the
	// Home OS frame, only with a one-time ticket from Home OS (see internal/harelay).
	haRelay = harelay.New([]byte(haSecret), func() harelay.Config {
		h := serverConf.Get().HomeAssistant
		return harelay.Config{Enabled: h.Enabled && h.Relay(), Target: h.URL, Remember: h.RelayRemember}
	})
	haRelay.SetLoginStore(&harelay.LoginStore{
		Load: func() string { v, _ := db.GetKV(database, "ha_relay_logins"); return v },
		Save: func(v string) error { return db.SetKV(database, "ha_relay_logins", v) },
		Key:  harelay.LoadKeyFile(filepath.Join(cfg.DataDir, "ha-relay.key")),
	})
	haRelay.SetUserCheck(authMgr.UserActive)
	haRelay.AdoptLegacy(authMgr.FirstAdminID())
	haPort := ""
	if p := strings.TrimSpace(cfg.HAPort); p != "" && p != "0" && p != "off" {
		haPort = p
		go func() {
			relaySrv := &http.Server{Addr: ":" + p, Handler: haRelay, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 120 * time.Second}
			log.Printf("Home Assistant relay listening on :%s", p)
			if err := relaySrv.ListenAndServe(); err != nil {
				log.Printf("Home Assistant relay: %v", err)
			}
		}()
	}
	registerHomeAssistant(mux, authMgr.Admin, func() serverconf.HomeAssistant { return serverConf.Get().HomeAssistant }, haRelay, haPort)
	odBase := func(ctx context.Context) string {
		if u := serverConf.Get().OmniDriveURL; u != "" {
			return u
		}
		apps, _ := buildApps(ctx)
		for _, a := range apps {
			if a.Core == "files" && a.LocalURL != "" {
				return strings.TrimRight(a.LocalURL, "/")
			}
		}
		return ""
	}
	registerOmniDrive(mux, authMgr.Protect, odClient, odBase, func() string { return serverConf.Get().OmniDriveToken })
	odBackup := &omniDriveBackup{
		od: odClient, base: odBase, conf: serverConf.Get,
		export: func() ([]byte, error) {
			p, err := db.ExportBackup(database, config.Version)
			if err != nil {
				return nil, err
			}
			attachAuthKey(cfg.DataDir, p)
			return json.Marshal(p)
		},
		loadLast: func() string { v, _ := db.GetKV(database, "omnidrive_backup_last"); return v },
		saveLast: func(v string) { _ = db.SetKV(database, "omnidrive_backup_last", v) },
	}
	registerOmniDriveFiles(mux, authMgr.Protect, authMgr.Admin, odClient, odBase, func() string { return serverConf.Get().OmniDriveToken }, iconStore, odBackup)
	go odBackup.schedule(context.Background())

	// 3c. Weather (Open-Meteo through the server, cached) for the widgets and the Weather app.
	weatherSvc := weather.New()
	mux.HandleFunc("GET /api/weather", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		p, err := weather.ParseParams(r.URL.Query())
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		body, stale, err := weatherSvc.Forecast(ctx, p)
		if err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		if stale {
			w.Header().Set("X-Weather-Stale", "1")
		}
		_, _ = w.Write(body)
	}))

	mux.HandleFunc("GET /api/weather/air", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		p, err := weather.ParseParams(r.URL.Query())
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		body, _, err := weatherSvc.Air(ctx, p)
		if err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(body)
	}))

	mux.HandleFunc("GET /api/weather/search", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 12*time.Second)
		defer cancel()
		body, err := weatherSvc.Search(ctx, r.URL.Query().Get("q"), r.URL.Query().Get("lang"))
		if err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("Cache-Control", "no-store")
		_, _ = w.Write(body)
	}))

	// 3b. Calendar & Notes (built-in apps)
	registerPIM(mux, authMgr.Protect, database)
	registerClock(mux, authMgr.Protect, database)

	// 4. UI Settings
	mux.HandleFunc("GET /api/settings", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		raw, err := db.GetSettingsJSON(database, auth.UserID(r))
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte(raw))
	}))

	mux.HandleFunc("PUT /api/settings", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var raw json.RawMessage
		r.Body = http.MaxBytesReader(w, r.Body, 1<<20)
		if err := json.NewDecoder(r.Body).Decode(&raw); err != nil {
			writeError(w, http.StatusBadRequest, "invalid settings json")
			return
		}
		uid := auth.UserID(r)
		if err := db.SaveSettingsJSON(database, uid, string(raw)); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		// The lock screen reads the household copy (user 0). Only an administrator
		// updates that copy; a family account keeps its own settings.
		if auth.IsAdmin(r) {
			_ = db.SaveSettingsJSON(database, 0, string(raw))
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(raw)
	}))

	// 5. Backup & Restore JSON
	mux.HandleFunc("GET /api/backup/export", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		payload, err := db.ExportBackup(database, config.Version)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		attachAuthKey(cfg.DataDir, payload)
		w.Header().Set("Content-Disposition", `attachment; filename="home-os-backup.json"`)
		writeJSON(w, http.StatusOK, payload)
	}))

	mux.HandleFunc("POST /api/backup/import", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var payload db.BackupPayload
		r.Body = http.MaxBytesReader(w, r.Body, 32<<20)
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "invalid backup json")
			return
		}
		if err := db.ImportBackup(database, payload); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if id := authMgr.FirstAdminID(); id > 0 {
			_ = db.ClaimSharedRows(database, id)
		}
		if err := restoreAuthKey(cfg.DataDir, payload.AuthKey, authMgr, serverConf); err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "restored"})
	}))

	// 6. Docker Auto-Discovery
	mux.HandleFunc("GET /api/docker/discovered", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		containers, err := dockerClient.ListContainers(r.Context())
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}

		savedApps, _ := db.ListApps(database)
		pinned := make(map[string]bool, len(savedApps))
		for _, a := range savedApps {
			pinned[a.ID] = true
			if a.ContainerID != "" {
				pinned[a.ContainerID] = true
			}
		}

		discovered := make([]docker.ContainerInfo, 0)
		for i := range containers {
			autoIcon(&containers[i])
		}
		for _, c := range containers {
			if !pinned[c.ID] {
				// Pinned app whose container was recreated (new ID): match by name.
				for _, a := range savedApps {
					if a.ContainerID != "" && docker.FindContainer([]docker.ContainerInfo{c}, "", a.Name) != nil {
						pinned[c.ID] = true
						break
					}
				}
			}
			// Core apps (AppManager Pro) are always on the home screen already.
			if pinned[c.ID] || c.AutoEnabled || c.Hidden || (coreOf(c) != "" && c.LocalURL != "") {
				continue
			}
			if c.PublicPort > 0 || c.LocalURL != "" {
				discovered = append(discovered, c)
			}
		}
		writeJSON(w, http.StatusOK, discovered)
	}))

	// 6b. App icons
	mux.HandleFunc("GET /api/icons/search", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
		defer cancel()
		err := iconStore.EnsureCatalog(ctx)
		writeJSON(w, http.StatusOK, map[string]any{
			"available": err == nil,
			"results":   iconStore.Search(r.URL.Query().Get("q"), 48),
		})
	}))
	mux.HandleFunc("GET /api/icons/di/{file}", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		iconStore.ServeDashboardIcon(w, r, r.PathValue("file"))
	}))
	mux.HandleFunc("GET /api/icons/file/{name}", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		iconStore.ServeFile(w, r, r.PathValue("name"))
	}))
	mux.HandleFunc("POST /api/icons/upload", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		ref, err := iconStore.SaveUpload(r.Body)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"icon": ref})
	}))
	mux.HandleFunc("POST /api/wallpaper", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		ref, err := iconStore.SaveWallpaper(r.Body)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"image": ref})
	}))
	mux.HandleFunc("POST /api/icons/favicon", authMgr.Admin(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			URL string `json:"url"`
		}
		r.Body = http.MaxBytesReader(w, r.Body, 8<<10)
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		ref, err := iconStore.FetchFavicon(ctx, body.URL)
		if err != nil {
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"icon": ref})
	}))

	// 7. In-App Reverse Proxy (Protected)
	mux.HandleFunc("/proxy/{id}", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, "/proxy/"+r.PathValue("id")+"/", http.StatusMovedPermanently)
	}))
	mux.HandleFunc("/proxy/{id}/", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		proxyHandler.ServeApp(w, r, r.PathValue("id"))
	}))

	// 8. Serve Embedded React SPA
	distFS, err := fs.Sub(web.DistFS, "dist")
	if err != nil {
		log.Fatalf("embed dist fs failed: %v", err)
	}
	fileServer := http.FileServer(http.FS(distFS))

	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/api/") || strings.HasPrefix(r.URL.Path, "/proxy/") {
			http.NotFound(w, r)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, "/")
		if path != "" {
			if _, err := fs.Stat(distFS, path); err == nil {
				setStaticCacheHeaders(w, path)
				fileServer.ServeHTTP(w, r)
				return
			}
		}
		setStaticCacheHeaders(w, "index.html")
		r.URL.Path = "/"
		fileServer.ServeHTTP(w, r)
	})

	rootHandler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		// Requests that "escape" an embedded app (/proxy/{id}/) – e.g. absolute
		// asset paths built by JS or `location.href = '/login'` – are routed back
		// to that app instead of hitting Home OS itself.
		if !strings.HasPrefix(r.URL.Path, "/proxy/") {
			if refAppID := proxy.AppIDFromReferer(r); refAppID != "" && authMgr.Status(r).Authenticated {
				proxyHandler.HandleEscaped(w, r, refAppID)
				return
			}
		}
		mux.ServeHTTP(w, r)
	})

	srv := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           withSecurityHeaders(rootHandler),
		ReadHeaderTimeout: 10 * time.Second,
		IdleTimeout:       120 * time.Second,
	}

	log.Printf("Home OS %s listening on :%s", config.Version, cfg.Port)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("server error: %v", err)
	}
}

const securityCSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
	"img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https://api.github.com https://api.rainviewer.com; " +
	"frame-src 'self' http: https:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'"

// withSecurityHeaders sets the browser headers on Home OS itself. Proxied apps
// (including requests that escaped /proxy/{id}/) are left alone: their pages
// load their own scripts, and a CSP here would break them.
func withSecurityHeaders(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, "/proxy/") && proxy.AppIDFromReferer(r) == "" {
			h := w.Header()
			h.Set("X-Content-Type-Options", "nosniff")
			h.Set("Referrer-Policy", "strict-origin-when-cross-origin")
			h.Set("X-Frame-Options", "SAMEORIGIN")
			h.Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
			h.Set("Content-Security-Policy", securityCSP)
		}
		next.ServeHTTP(w, r)
	})
}

func attachAuthKey(dataDir string, p *db.BackupPayload) {
	b, err := os.ReadFile(filepath.Join(dataDir, "auth.key"))
	if err != nil || len(b) != 32 {
		return
	}
	p.AuthKey = base64.StdEncoding.EncodeToString(b)
}

func restoreAuthKey(dataDir, raw string, mgr *auth.Manager, conf *serverconf.Store) error {
	raw = strings.TrimSpace(raw)
	if raw == "" {
		return nil
	}
	b, err := base64.StdEncoding.DecodeString(raw)
	if err != nil || len(b) != 32 {
		return fmt.Errorf("backup auth key is invalid")
	}
	path := filepath.Join(dataDir, "auth.key")
	if err := os.WriteFile(path, b, 0o600); err != nil {
		return err
	}
	if err := mgr.ReloadKey(dataDir); err != nil {
		return err
	}
	return conf.UseBox(mgr)
}

// loadRelaySecret returns the Home Assistant relay HMAC secret. A value that
// was stored in the clear is sealed with auth.key; the bool is true only then,
// so a brand-new secret does not force a database scrub.
func loadRelaySecret(conn *sql.DB, box interface {
	Seal(string) (string, error)
	Open(string) (string, error)
}) (string, bool, error) {
	raw, err := db.GetKV(conn, "ha_relay_secret")
	if err != nil {
		return "", false, err
	}
	if strings.HasPrefix(raw, "v1:") {
		plain, err := box.Open(raw)
		return plain, false, err
	}
	fresh := len(raw) < 32
	if fresh {
		raw = harelay.NewSecret()
	}
	sealed, err := box.Seal(raw)
	if err != nil {
		return "", false, err
	}
	if err := db.SetKV(conn, "ha_relay_secret", sealed); err != nil {
		return "", false, err
	}
	return raw, !fresh, nil
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}

// setStaticCacheHeaders keeps the home-screen app from getting stuck on an old
// version: the page, the service worker and the manifest are always revalidated,
// while content-hashed build assets can be cached for a year.
func setStaticCacheHeaders(w http.ResponseWriter, path string) {
	switch {
	case strings.HasPrefix(path, "assets/"):
		w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
	case strings.HasPrefix(path, "icons/apps/"):
		w.Header().Set("Cache-Control", "no-cache") // redrawn icons show up at once
	case path == "index.html", path == "sw.js", path == "sw-bypass.js", path == "sw-push.js", path == "registerSW.js",
		path == "manifest.webmanifest", strings.HasPrefix(path, "workbox-"):
		w.Header().Set("Cache-Control", "no-cache")
	default:
		w.Header().Set("Cache-Control", "public, max-age=3600")
	}
}
