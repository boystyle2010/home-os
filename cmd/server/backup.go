package main

import (
	"database/sql"
	"encoding/json"
	"net/http"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/config"
	"github.com/boystyle2010/home-os/internal/db"
)

// registerBackup adds the plain JSON export: settings, apps, calendar, notes and
// clock. It holds the notes of every account in the clear, so an unlocked screen is
// not enough. Restoring one goes through the preview, like an encrypted file.
func registerBackup(mux *http.ServeMux, admin func(http.HandlerFunc) http.HandlerFunc, database *sql.DB, authMgr *auth.Manager) {
	mux.HandleFunc("POST /api/backup/export", admin(func(w http.ResponseWriter, r *http.Request) {
		var in struct {
			Current string `json:"current"`
		}
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 8<<10)).Decode(&in); err != nil {
			backupError(w, badFile("invalid json"))
			return
		}
		if !authMgr.Confirm(w, r, in.Current) {
			return
		}
		payload, err := db.ExportBackup(database, config.Version)
		if err != nil {
			backupError(w, err)
			return
		}
		authMgr.LogBackup(r, false, "plain")
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("Content-Disposition", `attachment; filename="home-os-backup.json"`)
		writeJSON(w, http.StatusOK, payload)
	}))
}
