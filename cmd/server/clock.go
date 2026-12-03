package main

import (
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"

	"github.com/boystyle2010/home-os/internal/db"
)

// registerClock adds the Clock app API: world clocks, timers, the stopwatch and
// countdowns. GET returns everything plus the server time (clients correct their clock).
func registerClock(mux *http.ServeMux, protect protector, conn *sql.DB) {
	kinds := map[string]string{"cities": "city", "timers": "timer", "countdowns": "countdown"}
	body := func(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
		b, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 64*1024))
		if err != nil {
			writeError(w, http.StatusBadRequest, "request too large")
			return nil, false
		}
		return b, true
	}
	fail := func(w http.ResponseWriter, err error) {
		if errors.Is(err, db.ErrNotFound) {
			writeError(w, http.StatusNotFound, "not found")
			return
		}
		writeError(w, http.StatusBadRequest, err.Error())
	}
	kindOf := func(w http.ResponseWriter, r *http.Request) (string, bool) {
		k, ok := kinds[r.PathValue("kind")]
		if !ok {
			writeError(w, http.StatusNotFound, "unknown list")
		}
		return k, ok
	}

	mux.HandleFunc("GET /api/clock", protect(func(w http.ResponseWriter, r *http.Request) {
		st, err := db.GetClock(conn)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, st)
	}))
	mux.HandleFunc("PUT /api/clock/stopwatch", protect(func(w http.ResponseWriter, r *http.Request) {
		b, ok := body(w, r)
		if !ok {
			return
		}
		var s db.Stopwatch
		if err := json.Unmarshal(b, &s); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		saved, err := db.SaveStopwatch(conn, s)
		if err != nil {
			fail(w, err)
			return
		}
		writeJSON(w, http.StatusOK, saved)
	}))
	mux.HandleFunc("PUT /api/clock/{kind}/order", protect(func(w http.ResponseWriter, r *http.Request) {
		kind, ok := kindOf(w, r)
		if !ok {
			return
		}
		var ids []string
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 64*1024)).Decode(&ids); err != nil {
			writeError(w, http.StatusBadRequest, "invalid json")
			return
		}
		if err := db.ReorderClock(conn, kind, ids); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	save := func(id string) http.HandlerFunc {
		return func(w http.ResponseWriter, r *http.Request) {
			kind, ok := kindOf(w, r)
			if !ok {
				return
			}
			b, ok := body(w, r)
			if !ok {
				return
			}
			item, err := db.DecodeClockItem(kind, b)
			if err != nil {
				fail(w, err)
				return
			}
			if id == "path" {
				id = r.PathValue("id")
			}
			saved, err := db.SaveClockItem(conn, kind, id, item)
			if err != nil {
				fail(w, err)
				return
			}
			status := http.StatusOK
			if id == "" {
				status = http.StatusCreated
			}
			writeJSON(w, status, saved)
		}
	}
	mux.HandleFunc("POST /api/clock/{kind}", protect(func(w http.ResponseWriter, r *http.Request) { save("")(w, r) }))
	mux.HandleFunc("PUT /api/clock/{kind}/{id}", protect(func(w http.ResponseWriter, r *http.Request) { save("path")(w, r) }))
	mux.HandleFunc("DELETE /api/clock/{kind}/{id}", protect(func(w http.ResponseWriter, r *http.Request) {
		kind, ok := kindOf(w, r)
		if !ok {
			return
		}
		if err := db.DeleteClockItem(conn, kind, r.PathValue("id")); err != nil {
			fail(w, err)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
}
