package main

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/appmanager"
	"github.com/boystyle2010/home-os/internal/db"
	"github.com/boystyle2010/home-os/internal/docker"
	"github.com/boystyle2010/home-os/internal/icons"
)

// coreOf marks the Home OS family apps that are part of Home OS itself:
// "apps" = AppManager Pro, "files" = OmniDrive Pro, "system" = Ubuntu Update, "backup" =
// Backup Manager Pro (label `homeos.core: apps|files|system|backup`, or detected by name / image).
func coreOf(c docker.ContainerInfo) string {
	if v := strings.TrimSpace(strings.ToLower(c.Labels["homeos.core"])); v != "" {
		if v == "apps" || v == "files" || v == "system" || v == "backup" {
			return v
		}
		return ""
	}
	switch icons.Builtin(c.RawName, c.Image) {
	case "hos:appmanager":
		return "apps"
	case "hos:omnidrive":
		return "files"
	case "hos:ubuntu-update":
		return "system"
	case "hos:backup-manager":
		return "backup"
	}
	return ""
}

// coreName is the fixed home-screen name of a core app (renaming is not offered:
// Home OS must always find it again, also after its container is recreated).
func coreName(core string) string {
	switch core {
	case "apps":
		return "App Manager"
	case "files":
		return "Files"
	case "system":
		return "Ubuntu Update"
	case "backup":
		return "Backup Manager"
	}
	return ""
}

// findMovedContainer finds the container of a pinned app whose container was
// recreated (new ID, e.g. after an update) and whose name no longer matches the
// container (the app was renamed): first the same published address, then the
// same core app (AppManager / OmniDrive, recognised from the app's icon or name).
// Containers in claimed already belong to another app.
func findMovedContainer(containers []docker.ContainerInfo, app db.App, claimed map[string]bool) *docker.ContainerInfo {
	if want := hostPort(app.LocalURL); want != "" {
		for i := range containers {
			if !claimed[containers[i].ID] && hostPort(containers[i].LocalURL) == want {
				return &containers[i]
			}
		}
	}
	core := ""
	switch icons.Builtin(app.Icon, app.Name) {
	case "hos:appmanager":
		core = "apps"
	case "hos:omnidrive":
		core = "files"
	case "hos:ubuntu-update":
		core = "system"
	case "hos:backup-manager":
		core = "backup"
	}
	if core == "" {
		return nil
	}
	var found *docker.ContainerInfo
	for i := range containers {
		if !claimed[containers[i].ID] && coreOf(containers[i]) == core {
			if found != nil {
				return nil // two candidates: don't guess
			}
			found = &containers[i]
		}
	}
	return found
}

// hostPort is "host:port" of an http(s) URL ("" when it has no explicit port).
func hostPort(raw string) string {
	u, err := url.Parse(strings.TrimSpace(raw))
	if err != nil || u.Port() == "" {
		return ""
	}
	return strings.ToLower(u.Hostname()) + ":" + u.Port()
}

func registerAppManager(mux *http.ServeMux, protect protector, am *appmanager.Client, baseURL func(context.Context) string, token func() string) {
	fail := func(w http.ResponseWriter, err error) {
		var e *appmanager.Error
		if errors.As(err, &e) {
			writeError(w, e.Status, e.Msg)
			return
		}
		writeError(w, http.StatusBadGateway, err.Error())
	}

	mux.HandleFunc("GET /api/appmanager/status", protect(func(w http.ResponseWriter, r *http.Request) {
		maxAge := 60 * time.Second
		if r.URL.Query().Get("fresh") == "1" {
			maxAge = 0
		}
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, am.Status(ctx, baseURL(ctx), token(), maxAge))
	}))

	mux.HandleFunc("POST /api/appmanager/apps/{name}/{action}", protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 60*time.Second)
		defer cancel()
		out, err := am.Action(ctx, baseURL(ctx), token(), r.PathValue("name"), r.PathValue("action"))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	}))

	mux.HandleFunc("GET /api/appmanager/jobs/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
		defer cancel()
		out, err := am.Job(ctx, baseURL(ctx), token(), r.PathValue("id"))
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, out)
	}))
}
