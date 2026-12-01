package main

import (
	"context"
	"encoding/json"
	"io/fs"
	"log"
	"net/http"
	"os"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/config"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/docker"
	"github.com/boystyle2010/home-os/internal/icons"
	"github.com/boystyle2010/home-os/internal/network"
	"github.com/boystyle2010/home-os/internal/proxy"
	"github.com/boystyle2010/home-os/internal/system"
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
	authMgr, err := auth.NewManager(database, cfAccess)
	if err != nil {
		log.Fatalf("auth init failed: %v", err)
	}

	dockerClient := docker.NewClient(cfg.DockerSocket, cfg.LanIP)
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
		if slug := iconStore.Guess(c.RawName, c.Image, c.Name); slug != "" {
			c.Icon = "di:" + slug
		}
	}
	netDetector := network.NewDetector()
	sysCollector := system.NewCollector()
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
		writeJSON(w, http.StatusOK, map[string]any{
			"status":          "ok",
			"version":         config.Version,
			"commit":          config.Commit,
			"builtAt":         config.BuildDate,
			"dockerAvailable": dockerClient.Available(),
			"lanIp":           cfg.LanIP,
			"lanIpConfigured": os.Getenv("HOMEOS_LAN_IP") != "",
			"time":            time.Now().Format(time.RFC3339),
		})
	})

	mux.HandleFunc("GET /api/auth/status", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, authMgr.Status(r))
	})

	mux.HandleFunc("POST /api/auth/login", func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			PIN string `json:"pin"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if !authMgr.VerifyPIN(body.PIN) {
			writeError(w, http.StatusUnauthorized, "invalid pin")
			return
		}
		authMgr.IssueSessionCookie(w, r)
		writeJSON(w, http.StatusOK, authMgr.Status(r))
	})

	mux.HandleFunc("POST /api/auth/logout", func(w http.ResponseWriter, r *http.Request) {
		authMgr.ClearSessionCookie(w)
		writeJSON(w, http.StatusOK, map[string]string{"status": "locked"})
	})

	mux.HandleFunc("PUT /api/auth/pin", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			CurrentPIN string `json:"currentPin"`
			NewPIN     string `json:"newPin"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if authMgr.PinEnabled() && !authMgr.VerifyPIN(body.CurrentPIN) {
			writeError(w, http.StatusUnauthorized, "current pin incorrect")
			return
		}
		if err := authMgr.SetPIN(body.NewPIN); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		if strings.TrimSpace(body.NewPIN) != "" {
			authMgr.IssueSessionCookie(w, r)
		}
		writeJSON(w, http.StatusOK, authMgr.Status(r))
	}))

	// 2. Smart Network Detection
	mux.HandleFunc("GET /api/network", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, netDetector.Detect(r))
	}))

	mux.HandleFunc("GET /api/system", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, sysCollector.Read())
	}))
	// 3. Apps CRUD & Reorder
	mux.HandleFunc("GET /api/apps", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		savedApps, err := db.ListApps(database)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}

		containers, _ := dockerClient.ListContainers(r.Context())
		guessedGlyph := make(map[string]string, len(containers))
		for i := range containers {
			guessedGlyph[containers[i].ID] = containers[i].Icon
			autoIcon(&containers[i])
		}

		existingIDs := make(map[string]bool, len(savedApps))
		for i := range savedApps {
			app := &savedApps[i]
			existingIDs[app.ID] = true
			if app.ContainerID == "" {
				continue
			}
			c := docker.FindContainer(containers, app.ContainerID, app.Name)
			if c == nil {
				continue
			}
			existingIDs[c.ID] = true
			app.State = c.State
			changed := false
			if c.ID != app.ContainerID {
				app.ContainerID = c.ID // container was recreated (e.g. updated)
				changed = true
			}
			// Upgrade a still-default glyph to the app's real logo.
			if strings.HasPrefix(c.Icon, "di:") && app.Icon == guessedGlyph[c.ID] {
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
				})
			}
		}

		writeJSON(w, http.StatusOK, savedApps)
	}))

	mux.HandleFunc("POST /api/apps", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var app db.App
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

	mux.HandleFunc("PUT /api/apps/reorder", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var payload struct {
			IDs []string `json:"ids"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json payload")
			return
		}
		if err := db.ReorderApps(database, payload.IDs); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	}))

	mux.HandleFunc("PUT /api/apps/{id}", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var app db.App
		if err := json.NewDecoder(r.Body).Decode(&app); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json payload")
			return
		}
		app.ID = r.PathValue("id")
		if err := db.UpsertApp(database, app); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, app)
	}))

	mux.HandleFunc("DELETE /api/apps/{id}", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		if err := db.DeleteApp(database, r.PathValue("id")); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))

	// 4. UI Settings
	mux.HandleFunc("GET /api/settings", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		raw, err := db.GetSettingsJSON(database)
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
		if err := json.NewDecoder(r.Body).Decode(&raw); err != nil {
			writeError(w, http.StatusBadRequest, "invalid settings json")
			return
		}
		if err := db.SaveSettingsJSON(database, string(raw)); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(raw)
	}))

	// 5. Backup & Restore JSON
	mux.HandleFunc("GET /api/backup/export", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		payload, err := db.ExportBackup(database, config.Version)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Disposition", `attachment; filename="home-os-backup.json"`)
		writeJSON(w, http.StatusOK, payload)
	}))

	mux.HandleFunc("POST /api/backup/import", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var payload db.BackupPayload
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "invalid backup json")
			return
		}
		if err := db.ImportBackup(database, payload); err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "restored"})
	}))

	// 6. Docker Auto-Discovery
	mux.HandleFunc("GET /api/docker/discovered", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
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
			if pinned[c.ID] || c.AutoEnabled || c.Hidden {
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
	mux.HandleFunc("POST /api/icons/upload", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		ref, err := iconStore.SaveUpload(r.Body)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"icon": ref})
	}))
	mux.HandleFunc("POST /api/icons/favicon", authMgr.Protect(func(w http.ResponseWriter, r *http.Request) {
		var body struct {
			URL string `json:"url"`
		}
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
				fileServer.ServeHTTP(w, r)
				return
			}
		}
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
		Handler:           rootHandler,
		ReadHeaderTimeout: 10 * time.Second,
	}

	log.Printf("Home OS %s listening on :%s", config.Version, cfg.Port)
	if err := srv.ListenAndServe(); err != nil {
		log.Fatalf("server error: %v", err)
	}
}

func writeJSON(w http.ResponseWriter, status int, data any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(data)
}

func writeError(w http.ResponseWriter, status int, message string) {
	writeJSON(w, status, map[string]string{"error": message})
}
