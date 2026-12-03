package main

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/boystyle2010/home-os/internal/appmanager"
	"github.com/boystyle2010/home-os/internal/docker"
	"github.com/boystyle2010/home-os/internal/icons"
)

// coreOf marks the Home OS family apps that are part of Home OS itself:
// "apps" = AppManager Pro, "files" = OmniDrive Pro (label `homeos.core: apps|files`,
// or detected by name / image).
func coreOf(c docker.ContainerInfo) string {
	if v := strings.TrimSpace(strings.ToLower(c.Labels["homeos.core"])); v != "" {
		if v == "apps" || v == "files" {
			return v
		}
		return ""
	}
	switch icons.Builtin(c.RawName, c.Image) {
	case "hos:appmanager":
		return "apps"
	case "hos:omnidrive":
		return "files"
	}
	return ""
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
