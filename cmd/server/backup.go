package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/boystyle2010/home-os/internal/auth"
	"github.com/boystyle2010/home-os/internal/config"
	"github.com/boystyle2010/home-os/internal/db"
)

// registerBackup adds the JSON backup: settings, apps, calendar, notes and clock.
func registerBackup(mux *http.ServeMux, admin func(http.HandlerFunc) http.HandlerFunc, database *sql.DB, authMgr *auth.Manager) {
	mux.HandleFunc("GET /api/backup/export", admin(func(w http.ResponseWriter, r *http.Request) {
		payload, err := db.ExportBackup(database, config.Version)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Content-Disposition", `attachment; filename="home-os-backup.json"`)
		writeJSON(w, http.StatusOK, payload)
	}))

	mux.HandleFunc("POST /api/backup/import", admin(func(w http.ResponseWriter, r *http.Request) {
		var payload db.BackupPayload
		dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, 32<<20))
		if err := dec.Decode(&payload); err != nil {
			writeError(w, http.StatusBadRequest, "invalid backup json")
			return
		}
		if _, err := dec.Token(); !errors.Is(err, io.EOF) { // the file must end here
			writeError(w, http.StatusBadRequest, "invalid backup json")
			return
		}
		known, err := authMgr.UserIDs()
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		// Rows of an account this machine does not have (a backup of another
		// machine, or a backup without owners) go to the first administrator.
		// Nobody could see them otherwise.
		first := authMgr.FirstAdminID()
		owner := func(id int64) int64 {
			if known[id] {
				return id
			}
			return first
		}
		if err := db.ImportBackup(database, payload, owner); err != nil {
			status := http.StatusInternalServerError
			if errors.Is(err, db.ErrBadBackup) {
				status = http.StatusBadRequest
			}
			writeError(w, status, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, map[string]string{"status": "restored"})
	}))
}
