package main

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/boystyle2010/home-os/internal/omnidrive"
)

// registerOmniDrive adds the OmniDrive Pro routes (read-only token held by the server).
func registerOmniDrive(mux *http.ServeMux, protect protector, od *omnidrive.Client, baseURL func(context.Context) string, token func() string) {
	mux.HandleFunc("GET /api/omnidrive/status", protect(func(w http.ResponseWriter, r *http.Request) {
		maxAge := 10 * time.Minute
		fresh := r.URL.Query().Get("fresh") == "1"
		if fresh {
			maxAge = 0
		}
		ctx, cancel := context.WithTimeout(r.Context(), 45*time.Second)
		defer cancel()
		writeJSON(w, http.StatusOK, od.Status(ctx, baseURL(ctx), token(), maxAge, r.URL.Query().Get("refresh") == "1"))
	}))
	mux.HandleFunc("GET /api/omnidrive/list", protect(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), 20*time.Second)
		defer cancel()
		out, err := od.List(ctx, baseURL(ctx), token(), r.URL.Query().Get("path"))
		if err != nil {
			var e *omnidrive.Error
			if errors.As(err, &e) {
				writeError(w, e.Status, e.Msg)
				return
			}
			writeError(w, http.StatusBadGateway, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, out)
	}))
}
